# Security Policy

> Leia em português: [SECURITY.pt-BR.md](SECURITY.pt-BR.md)

PapyrusPDF opens documents that may come from anyone, so we take security reports seriously. Thank you for reporting responsibly.

## Supported versions

Only the latest release published on [GitHub Releases](https://github.com/lucaszuzu17/PapyrusPDF/releases/latest) receives security fixes. Fixes are shipped as a new release; older versions are not patched. If you use an older version, update to the latest one before reporting.

## Reporting a vulnerability

Please do **not** open a public issue for a vulnerability.

Report it privately through GitHub:

1. Open the repository's **Security** tab.
2. Click **Report a vulnerability** (or go straight to the [private reporting form](https://github.com/lucaszuzu17/PapyrusPDF/security/advisories/new)).
3. Describe the problem, the PapyrusPDF version, your Windows version, and the steps to reproduce it. If a specific PDF triggers it, attach a minimal sample.

Only the maintainer can see the report. If the form is not available, open a public issue that says only that you have a security report and asks for a private channel, without any details of the problem.

## What is in scope

PapyrusPDF is a desktop app for Windows with no servers, accounts or online services. In scope:

- The app and its installer as published on GitHub Releases.
- A document (PDF, image, HTML or Markdown) that makes the app run code, read or write files the user did not choose, or crash in a way that loses data.
- Any way the app sends data off the computer. The app is meant to be 100% offline, so any network connection is a bug.
- Digital signing or signature verification giving a wrong result.
- Ways to abuse the app's inter-process interfaces, or to make the published app run outside code through the click-through test hook, which only the test build should have.

Out of scope:

- Problems that need an attacker who already controls the user's computer or account.
- The Windows SmartScreen warning on first run: the installer is not code-signed yet (on the ideas list).
- Vulnerabilities in third-party libraries (MuPDF, Electron, ONNX Runtime, tesseract.js, node-forge) that do not affect PapyrusPDF. Please report those to the library's own project; tell us if PapyrusPDF is affected.

## What happens after you report

- The maintainer reads the report, may ask questions in the private advisory, and confirms whether it is a vulnerability.
- The fix is prepared privately and published in a new release. The advisory is then made public, crediting you unless you prefer otherwise.
- PapyrusPDF is maintained by one person in their own time, so there is no guaranteed response time, but security reports come first.
