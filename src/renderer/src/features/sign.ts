import { localeTag } from "../../../shared/i18n.ts";
import { engine } from "../api.ts";
import { shouldWarnBeforeSave } from "../rewrite-guard.ts";
import { type App, base } from "./shared.ts";

export async function signWithA1(a: App): Promise<void> {
  const { t, lang } = a;
  // Signing a signed document that can no longer be appended to rewrites it: warn first (FR6.2).
  const [signed, mode] = await Promise.all([engine.hasSignatures(), engine.saveMode()]).catch(
    () => [true, "rewrite"] as const,
  );
  if (shouldWarnBeforeSave(signed, mode)) {
    const ok = await a.ask({
      kind: "confirm",
      title: t("sig.rewriteTitle"),
      okLabel: t("sig.rewriteContinue"),
      message: t("sig.rewriteActionMsg"),
    });
    if (!ok) return;
  }
  const [pfx] = await window.papyrus.openDialog({ title: t("feat.signOpen"), pfx: true });
  if (!pfx) return;
  const v = await a.askForm({
    title: t("feat.signTitle", { name: pfx.name }),
    okLabel: t("feat.signOk"),
    message: t("feat.signMsg"),
    fields: [
      { id: "pw", label: t("feat.signPw"), type: "password", value: "", span: 6 },
      {
        id: "reason",
        label: t("feat.signReason"),
        type: "text",
        value: "",
        span: 3,
        placeholder: t("feat.signReasonPh"),
      },
      { id: "location", label: t("feat.signLoc"), type: "text", value: "", span: 3, placeholder: t("feat.signLocPh") },
      { id: "visible", label: t("feat.signVisible", { n: a.page + 1 }), type: "checkbox", value: true, span: 6 },
    ],
    validate: (f) => (String(f.pw).length ? null : t("feat.signPwErr")),
  });
  if (!v) return;

  const certInfo = await a.task(t("feat.signValidating"), () => engine.inspectPfx(pfx.bytes, String(v.pw)));
  if (!certInfo) return;
  const tag = localeTag(lang);
  if (certInfo.expired) {
    const ok = await a.ask({
      kind: "confirm",
      title: t("feat.signExpiredTitle"),
      okLabel: t("feat.signExpiredOk"),
      message: t("feat.signExpiredMsg", {
        cn: certInfo.commonName,
        from: new Date(certInfo.validFrom).toLocaleDateString(tag),
        to: new Date(certInfo.validTo).toLocaleDateString(tag),
      }),
    });
    if (ok === null) return;
  }

  const path = await window.papyrus.saveDialog(`${base(a)}_${t("feat.signSuffix")}.pdf`);
  if (!path) return;

  const pg = a.doc!.info.pages[a.page];
  const visible =
    v.visible && pg
      ? {
          page: a.page,
          rect: [pg.x + pg.width - 230, pg.y + pg.height - 92, pg.x + pg.width - 24, pg.y + pg.height - 24] as [
            number,
            number,
            number,
            number,
          ],
        }
      : undefined;

  await a.task(t("feat.signBusy"), async () => {
    const res = await engine.signDigital({
      pfxBytes: pfx.bytes,
      password: String(v.pw),
      reason: String(v.reason).trim() || undefined,
      location: String(v.location).trim() || undefined,
      visible,
    });
    await window.papyrus.writeFile(path, res.bytes);
    await a.adoptFile(path, res.bytes);
    a.notify(t("feat.signDone", { cn: res.cert.commonName, path }));
  });
}

export async function verifySignatures(a: App): Promise<void> {
  const { t, lang } = a;
  const path = a.doc?.path ?? null;
  const sigs = await a.task(t("feat.verifyBusy"), async () => {
    // Signatures cover the file on disk: check those bytes. A tab with no file yet lets the engine use
    // the bytes it opened, never a re-serialised copy (which would always look tampered).
    if (!path) return engine.verifySignatures();
    let bytes: Uint8Array;
    try {
      bytes = (await window.papyrus.readFile(path)).bytes;
    } catch {
      throw new Error(t("state.readErr", { target: path }));
    }
    return engine.verifySignatures(bytes);
  });
  if (!sigs) return;
  if (!sigs.length) {
    a.notify(t("feat.verifyNone"));
    return;
  }
  const STATUS: Record<string, string> = {
    valid: t("feat.verifyValid"),
    tampered: t("feat.verifyTampered"),
    invalid: t("feat.verifyInvalid"),
  };
  const tag = localeTag(lang);
  const lines = sigs.map((s, idx) =>
    [
      `${idx + 1}. ${s.signerName} — ${STATUS[s.status] ?? s.status}${s.certExpired ? ` (${t("feat.verifyExpired")})` : ""}`,
      s.issuer ? t("feat.verifyIssuer", { v: s.issuer }) : "",
      s.validTo
        ? t("feat.verifyValidity", {
            from: new Date(s.validFrom).toLocaleDateString(tag),
            to: new Date(s.validTo).toLocaleDateString(tag),
          })
        : "",
      s.reason ? t("feat.verifyReason", { v: s.reason }) : "",
      s.location ? t("feat.verifyLocation", { v: s.location }) : "",
      `   ${s.note}`,
      s.trustVerified === false || s.status === "valid" ? `   ${t("feat.verifyTrustNote")}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  await a.ask({
    kind: "confirm",
    title: t("feat.verifyTitle", { n: sigs.length }),
    okLabel: t("common.close"),
    message: lines.join("\n\n"),
  });
}

export async function autoDetectFields(a: App): Promise<void> {
  const { t } = a;
  const r = await a.task(t("feat.autoFldBusy", { n: a.page + 1 }), () => engine.autoDetectFields(a.page));
  if (!r) return;
  if (!r.created) {
    a.notify(t("feat.autoFldNone"));
    return;
  }
  await a.mutate("…", async () => r.info);
  a.notify(t("feat.autoFldDone", { count: r.created, page: a.page + 1 }));
}
