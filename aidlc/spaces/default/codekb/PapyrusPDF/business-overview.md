# Business Overview — PapyrusPDF

## Purpose

PapyrusPDF is a free, open-source (AGPL-3.0-or-later) PDF editor for Windows 10/11 x64. It runs 100% offline: it makes no network connections, keeps no cloud account and sends no telemetry. The product is aimed at Portuguese-, English- and Spanish-speaking users, with a strong Brazilian focus (LGPD redaction patterns for CPF/CNPJ/CEP/RG, ICP-Brasil A1 certificates, Excel pt-BR CSV with `;`). The project is published on GitHub (`lucaszuzu17/PapyrusPDF`) and distributed as an NSIS installer (`PapyrusPDF-Setup-<version>.exe`). The current version is 1.0.2 (CHANGELOG 2026-11-26). The product was formerly called "Papiro PDF". Profile migration code and many internal names still use "papiro" (see code-quality-assessment.md, "Portuguese and legacy identifiers").

## Users and Value

| Actor | What they do | Value |
|---|---|---|
| Office / legal / public-sector user | Reads, annotates, edits, signs, protects and prints PDFs | Acrobat/Foxit-class features with no subscription and no data leaving the machine |
| Records / compliance clerk | Batch OCR, Bates numbering, LGPD redaction, metadata sanitising | Repeatable document-handling pipelines that work offline |
| Contributor (target of this intent) | Builds, tests and changes the code | Needs docs, CI and readable English code (not present today) |

## Key Functionality (grouped as the Ribbon tabs group it)

- **Read and navigate**: continuous or two-page view, tabs (one document per tab), thumbnails, outline, search, full screen, read modes (sepia/dark), offline text-to-speech, measuring tool, recent files that reopen at the last page.
- **Edit content**: in-place text editing that reuses the embedded font (falling back to a Windows font, then a Base-14 font, then Unicode fallbacks), find and replace, adding text, images, links and form fields, Type 3 font text recovery through OCR.
- **Annotate and review**: highlight, underline, strike-out, notes, free text, ink, shapes, lines and arrows, stamps, handwritten signature image, comment panel, comment-summary export (PDF/MD/CSV).
- **Organise pages**: rotate, delete, reorder (drag and drop), insert blank pages, insert from PDF or images, extract, split, crop, normalise to A4/Letter, page labels, Bates numbering, header/footer/page numbers, watermark add and remove.
- **Protect and comply**: AES-256 password and permission protection, recipient-marked and image-only copies, removing protection, smart redaction (CPF, CNPJ, e-mail, phone, CEP, RG, card, custom regex), applying redactions, flattening, metadata sanitising.
- **Sign**: cryptographic PAdES-style `adbe.pkcs7.detached` signing with an A1 `.pfx/.p12` certificate (visible or invisible) and offline signature verification (integrity only: no OCSP/CRL).
- **OCR**: neural PaddleOCR (PP-OCRv4 detection + PP-OCRv5 Latin recognition + orientation classifier) by default, Tesseract best/fast as a fallback, with deskew, shadow removal and contrast clean-up. Recognised text becomes an invisible searchable text layer.
- **Convert and export**: images → PDF, HTML/Markdown → PDF (offline Chromium), PDF → Word (.docx), text, CSV tables, PNG/JPG images, compression and optimisation with a space audit, PDF comparison (text diff + visual diff).
- **Batch**: multi-step pipelines over many files (OCR, normalise, LGPD redaction, sanitise, flatten, watermark, page numbers, continuous Bates numbering, compress), with presets.
- **Print**: Foxit-style dialog with live preview, scale, poster tiling, N-up, booklet, duplex, grayscale, ranges and subsets, direct printer choice.
- **Resilience**: crash-recovery drafts every 45 s for the active dirty tab, undo that survives saves (snapshot stack capped at 6 entries / 40 MB), atomic file writes, single-instance window with Explorer file association.

## Business Domain Terms

| Term | Meaning in this codebase |
|---|---|
| Bates numbering | Sequential legal page stamps (e.g. `PROC-000001`), continuous across a batch |
| LGPD | Brazil's data-protection law; drives the redaction pattern presets |
| A1 certificate | ICP-Brasil software certificate (`.pfx/.p12`) used for digital signatures |
| Type 3 font | Vector glyph font often produced without `/ToUnicode`; text is recovered with OCR |
| Recipient copy | Export carrying a non-removable "copy of <name>" watermark and footer |
| Recovery draft | Auto-saved bytes of an unsaved tab, kept in `userData/recovery` until clean exit |

## Constraints That Shape the Product

- Offline guarantee: spellchecker disabled, HTML→PDF uses a session that cancels all http/https/ws requests, and models and OCR data are bundled.
- Windows-only: system-font discovery reads the Windows registry and font folders, and the installer is NSIS x64.
- AGPL-3.0: MuPDF's licence makes the whole application AGPL. Third-party credits are listed in README.md.

For components see component-inventory.md; for quality state and risks see code-quality-assessment.md.
