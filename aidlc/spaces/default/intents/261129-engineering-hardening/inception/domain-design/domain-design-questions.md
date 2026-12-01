# Domain Design — Questions

Context: the requirements (`inception/requirements-analysis/requirements.md`) and the code knowledge base (`aidlc/spaces/default/codekb/PapyrusPDF/architecture.md`, `component-inventory.md`) describe 21 existing building blocks. These questions settle how the bigger changes fit into them. They are technical, so each has a recommended answer with a plain reason.

## Q1. [Architect] How to split the PDF engine core (2,856 lines, about 90 methods in one class)

The rest of the app calls the engine through one object. Splitting it changes how much of the app has to change at once.

A. Keep the one engine object with the same methods, and move the work into smaller topic modules (pages, text, annotations, security, export, decorate, forms, render) that it hands off to; nothing that calls the engine changes (recommended)
B. Break the engine into several separate objects that the worker calls directly
C. Only move out the helper code (text encoders, geometry) and leave the class mostly as it is
D. Not yet defined
X. Other (please specify)

[Answer]: A. Keep the one engine object with the same methods, and move the work into smaller topic modules (pages, text, annotations, security, export, decorate, forms, render) that it hands off to; nothing that calls the engine changes (recommended)

## Q2. [Architect] Which engine actions the screens are allowed to call (fixes a Medium problem)

Today the screens can ask the background worker to run any engine method, including internal ones.

A. One shared list of allowed engine actions, used by both the screens and the worker; any other request is refused with a clear error (recommended)
B. The worker only refuses methods marked private, with no shared list
C. Leave it open
D. Not yet defined
X. Other (please specify)

[Answer]: A. One shared list of allowed engine actions, used by both the screens and the worker; any other request is refused with a clear error (recommended)

## Q3. [Architect] Keeping old saved settings working after the renames

Settings, the recent-files list and your saved handwritten signature are stored under Portuguese or "papiro" names.

A. One small "settings migration" step that runs at start-up: it copies each old name to its new name the first time, and the app keeps falling back to the old name if the new one is missing (recommended)
B. Every place in the code that reads a setting checks both names, with no central step
C. Keep the old names forever
D. Not yet defined
X. Other (please specify)

[Answer]: A. One small "settings migration" step that runs at start-up: it copies each old name to its new name the first time, and the app keeps falling back to the old name if the new one is missing (recommended)

## Q4. [Architect] The release smoke test without the testing back door (fixes a Medium problem)

The click-through tests run inside the packaged app through a hook that any environment variable can switch on, which is the back door.

A. Build a separate test version of the app for the smoke test; the installer you publish contains no test hook at all (recommended: strongest protection; the test version is built from the same code)
B. Keep the hook in the installer, but accept only a test file located inside the app's own install folder and passed on the command line
C. Drop the packaged smoke test and test only the development build
D. Not yet defined
X. Other (please specify)

[Answer]: A. Build a separate test version of the app for the smoke test; the installer you publish contains no test hook at all (recommended: strongest protection; the test version is built from the same code)

## Q5. [Architect] Turning on the main window's security sandbox (fixes part of a Medium problem)

A sandbox limits what the screens can do if something malicious ever ran in them. It might stop the bridge between the screens and the app from working.

A. Turn it on if the whole test suite and the click-through tests still pass; otherwise keep it off and record why in the architecture guide (recommended)
B. Turn it on regardless, and change the bridge as needed
C. Keep it off
D. Not yet defined
X. Other (please specify)

[Answer]: A. Turn it on if the whole test suite and the click-through tests still pass; otherwise keep it off and record why in the architecture guide (recommended)

## Q6. [Architect] Which actions on a signed PDF must warn first (fixes a High problem)

Small changes such as comments, highlights and form filling can be added to the end of the file so the signature stays valid. Some actions must rewrite the whole file and always break a signature.

A. Save small changes by adding them to the end of the file. Warn, with a Cancel button, before any action that rewrites the file: deleting, moving or rotating pages, compress, redact, flatten, protect with a password, remove watermarks, sanitise, and editing existing text (recommended)
B. Warn before every save of a signed PDF, whatever the change
C. Not yet defined
D. Not applicable
X. Other (please specify)

[Answer]: A. Save small changes by adding them to the end of the file. Warn, with a Cancel button, before any action that rewrites the file: deleting, moving or rotating pages, compress, redact, flatten, protect with a password, remove watermarks, sanitise, and editing existing text (recommended)

## Q7. [Architect] Crash-recovery copies after the fix (fixes a High problem)

Recovery copies are numbered 1, 2, 3 in every session, so a new session can overwrite an old copy.

A. Give each recovery copy a unique name made of the time and a random part; copies saved by version 1.0.2 are still found and offered for restore after the upgrade (recommended)
B. Unique names, but ignore copies from version 1.0.2
C. Not yet defined
D. Not applicable
X. Other (please specify)

[Answer]: A. Give each recovery copy a unique name made of the time and a random part; copies saved by version 1.0.2 are still found and offered for restore after the upgrade (recommended)

## Consolidated Summary Confirmation

- Engine split: one engine object keeps its methods and hands the work to smaller topic modules; nothing that calls the engine changes (Q1)
- Engine actions: one shared list of allowed actions used by the screens and the worker; anything else is refused with a clear error (Q2)
- Saved settings: one start-up migration step copies old names to new ones, with fallback to the old name (Q3)
- Smoke test: a separate test build runs the click-through tests; the published installer has no test hook (Q4)
- Sandbox: switched on if every test and click-through test still passes, otherwise kept off with the reason recorded (Q5)
- Signed PDFs: small changes are appended so signatures stay valid; a warning with Cancel comes before page delete/move/rotate, compress, redact, flatten, password protection, watermark removal, sanitise and editing existing text (Q6)
- Recovery copies: unique names from time plus a random part; copies from 1.0.2 are still offered for restore (Q7)

Does this all look correct before I generate the artifact?

- Looks correct
- Request changes

[Answer]: Looks correct
