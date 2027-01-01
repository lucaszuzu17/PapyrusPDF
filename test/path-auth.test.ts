// User-chosen file path authorization (H4) and window/URL/sender security policy tests (H1, M2).
// node --test test/path-auth.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { markdownToHtml } from "../src/main/markdown.ts";
import { PathAuthorizer } from "../src/main/path-auth.ts";
import {
  createConcurrencyGate,
  injectPrintCsp,
  isAllowedConvertUrl,
  isAllowedSessionUrl,
  isConvertFolder,
  isPathInsideDir,
  isTrustedMainSender,
  localFileUrlToPath,
  PRINT_CSP,
  sanitizeConvertPageSize,
} from "../src/main/window-policy.ts";

test("H4: PathAuthorizer rejects arbitrary paths and authorizes user-chosen files, folders and recents", () => {
  const auth = new PathAuthorizer();
  assert.equal(auth.isAllowed("C:\\Users\\Alice\\secret.pfx", "read"), false);
  assert.equal(auth.isAllowed("C:\\Users\\Alice\\secret.pfx", "write"), false);
  assert.equal(auth.canShowInFolder("C:\\Users\\Alice\\secret.pfx"), false);

  // Read-only authorization (e.g. open-dialog non-PDF or HTML source)
  assert.equal(auth.allowFile("C:\\Docs\\report.html", "read"), true);
  assert.equal(auth.isAllowed("c:\\docs\\report.html", "read"), true, "Windows case-insensitive match");
  assert.equal(auth.isAllowed("C:\\Docs\\report.html", "write"), false, "read grant does not allow write");
  assert.equal(auth.canShowInFolder("C:\\Docs\\report.html"), true);

  // Write authorization (e.g. save-dialog) also allows read-back (verifySignatures / reopen)
  assert.equal(auth.allowFile("C:\\Out\\signed.pdf", "write"), true);
  assert.equal(auth.isAllowed("C:\\Out\\signed.pdf", "write"), true);
  assert.equal(auth.isAllowed("C:\\Out\\signed.pdf", "read"), true);

  // Folder authorization (e.g. folder-dialog for split/exportImages/batch)
  assert.equal(auth.allowDir("C:\\Exports"), true);
  assert.equal(auth.isAllowed("C:\\Exports\\page_001.png", "write"), true);
  assert.equal(auth.isAllowed("C:\\Exports\\sub\\page_002.png", "read"), true);
  assert.equal(auth.isAllowed("C:\\Exports\\..\\Windows\\win.ini", "read"), false, "parent escape blocked");
  assert.equal(auth.isAllowed("C:\\Exports2\\page_001.png", "write"), false, "sibling prefix trick blocked");
  assert.equal(auth.isAllowed("D:\\Exports\\page_001.png", "write"), false, "cross-drive blocked");

  // Seeded recents from disk
  auth.seedRecents(["C:\\Recent\\contract.pdf", "\\\\fileserver\\team\\budget.pdf"]);
  assert.equal(auth.isAllowed("C:\\Recent\\contract.pdf", "read"), true);
  assert.equal(auth.isAllowed("C:\\Recent\\contract.pdf", "write"), true);
  assert.equal(auth.isAllowed("\\\\fileserver\\team\\budget.pdf", "read"), true);

  // Invalid / device paths are never authorized
  assert.equal(auth.allowFile("C:\\Docs\\CON.pdf", "readwrite"), false);
  assert.equal(auth.allowFile("\\\\.\\PhysicalDrive0", "read"), false);
  assert.equal(auth.allowDir("relative\\dir"), false);

  auth.reset();
  assert.equal(auth.isAllowed("C:\\Out\\signed.pdf", "read"), false);
});

test("H1: HTML/Markdown conversion URL allowlist blocks network, UNC/SMB and out-of-folder file reads", () => {
  const allowed = "C:\\Users\\Alice\\Docs";

  const permitted = [
    "file:///C:/Users/Alice/Docs/page.html",
    "file:///c:/users/alice/docs/images/logo.png",
    "data:image/png;base64,iVBORw0KGgo=",
    "blob:null/1234-5678",
  ];
  for (const url of permitted) {
    assert.equal(isAllowedConvertUrl(url, allowed), true, `should allow ${url}`);
  }

  const blocked = [
    "https://example.com/tracker.png",
    "http://127.0.0.1:8080/exfil",
    "wss://evil.example/ws",
    "ws://localhost:1234",
    "ftp://files.example/a.png",
    "mailto:victim@example.com",
    "ms-settings:defaultapps",
    "file://attacker.example/share/pixel.png",
    "file://///attacker.example/share/pixel.png",
    "file:///C:/Windows/win.ini",
    "file:///C:/Users/Alice/Docs/../secret.txt",
    "file:///C:/Users/Alice/Docs2/other.html",
    "file:///D:/Users/Alice/Docs/page.html",
    "not a url",
  ];
  for (const url of blocked) {
    assert.equal(isAllowedConvertUrl(url, allowed), false, `should block ${url}`);
  }
  assert.equal(localFileUrlToPath("file://evil-host/share/x.png"), null);
  assert.equal(isPathInsideDir("C:\\Docs\\a.html", "C:\\Docs"), true);
  assert.equal(isPathInsideDir("C:\\Docs2\\a.html", "C:\\Docs"), false);
});

test("H1: markdownToHtml sanitizes dangerous link schemes while preserving safe links", () => {
  const md = [
    "[Safe HTTPS](https://example.com/doc)",
    "[Safe Mail](mailto:team@example.com)",
    "[Anchor](#section-1)",
    "[Bad JS](javascript:alert(1))",
    "[Bad File](file:///C:/Windows/win.ini)",
    "[Bad UNC](//attacker/share/file.png)",
    "[Bad Data](data:text/html,<script>alert(1)</script>)",
  ].join("\n\n");
  const html = markdownToHtml(md, "Notes", "en");
  assert.match(html, /<a href="https:\/\/example\.com\/doc">Safe HTTPS<\/a>/);
  assert.match(html, /<a href="mailto:team@example\.com">Safe Mail<\/a>/);
  assert.match(html, /<a href="#section-1">Anchor<\/a>/);
  assert.doesNotMatch(html, /javascript:/i);
  assert.doesNotMatch(html, /file:\/\/\//i);
  assert.doesNotMatch(html, /attacker\/share/i);
  assert.doesNotMatch(html, /data:text\/html/i);
  assert.ok(html.includes("Bad JS"), "sanitized link preserves visible label");
  assert.ok(html.includes("<p>Bad File</p>"), "sanitized file link preserves visible label");
});

test("M2/H4: main session offline allowlist, sender validation, CSP injection and concurrency gate", () => {
  // Production mode (!devRendererUrl): blocks all HTTP/HTTPS/WS/FTP/UNC
  assert.equal(isAllowedSessionUrl("file:///C:/app/out/renderer/index.html"), true);
  assert.equal(isAllowedSessionUrl("data:image/png;base64,AA=="), true);
  assert.equal(isAllowedSessionUrl("blob:file:///1234"), true);
  assert.equal(isAllowedSessionUrl("https://cdn.example.com/app.js"), false);
  assert.equal(isAllowedSessionUrl("http://localhost:5173/"), false);
  assert.equal(isAllowedSessionUrl("file://attacker/share/x.png"), false);

  // Dev mode: allows matching Vite origin and HMR WebSocket only
  assert.equal(isAllowedSessionUrl("http://localhost:5173/src/main.tsx", "http://localhost:5173"), true);
  assert.equal(isAllowedSessionUrl("ws://localhost:5173/", "http://localhost:5173"), true);
  assert.equal(isAllowedSessionUrl("https://evil.example/a.js", "http://localhost:5173"), false);

  // Sender origin validation
  assert.equal(
    isTrustedMainSender({
      senderId: 1,
      mainWebContentsId: 1,
      isMainFrame: true,
      frameUrl: "file:///C:/app/out/renderer/index.html",
    }),
    true,
  );
  assert.equal(
    isTrustedMainSender({
      senderId: 2,
      mainWebContentsId: 1,
      isMainFrame: true,
      frameUrl: "file:///C:/app/out/renderer/index.html",
    }),
    false,
    "other webContents rejected",
  );
  assert.equal(
    isTrustedMainSender({
      senderId: 1,
      mainWebContentsId: 1,
      isMainFrame: false,
      frameUrl: "file:///C:/app/out/renderer/index.html",
    }),
    false,
    "subframe rejected",
  );
  assert.equal(
    isTrustedMainSender({
      senderId: 1,
      mainWebContentsId: 1,
      isMainFrame: true,
      frameUrl: "https://evil.example/",
    }),
    false,
    "remote origin rejected",
  );

  // Page size sanitizer, print CSP, convert folder detector
  assert.equal(sanitizeConvertPageSize("Letter"), "Letter");
  assert.equal(sanitizeConvertPageSize("A4"), "A4");
  assert.equal(sanitizeConvertPageSize("A0"), "A4");
  assert.equal(sanitizeConvertPageSize(null), "A4");

  const withCsp = injectPrintCsp('<!doctype html><html><head><meta charset="utf-8"><title>P</title></head></html>');
  assert.ok(withCsp.includes(PRINT_CSP));
  assert.equal(injectPrintCsp(withCsp), withCsp, "idempotent CSP injection");

  assert.equal(isConvertFolder("papyrus-html2pdf-abc123"), true);
  assert.equal(isConvertFolder("papyrus-print-abc123"), false);

  // Concurrency gate caps concurrent hidden windows
  const gate = createConcurrencyGate(2);
  const r1 = gate.acquire();
  const r2 = gate.acquire();
  const r3 = gate.acquire();
  assert.ok(r1 && r2);
  assert.equal(r3, null);
  assert.equal(gate.active(), 2);
  r1();
  r1(); // idempotent
  assert.equal(gate.active(), 1);
  const r4 = gate.acquire();
  assert.ok(r4);
  r2();
  r4();
  assert.equal(gate.active(), 0);
});
