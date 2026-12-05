# Requirements Analysis — Questions

Context: the scope (`ideation/scope-definition/scope-document.md`), the practices (`inception/practices-discovery/team-practices.md`) and the code review (`aidlc/spaces/default/codekb/PapyrusPDF/code-quality-assessment.md`) already settle most requirements. These questions cover what is still open: which of the 16 problems the review found get fixed now, how two of the serious ones should behave for users, how far the renaming goes, which documents to write, and how long the checks may take.

## Q1. [Product owner] Which problems from the code review get fixed in this round

The review found 16 problems: 3 High (recovery copies overwritten, saving breaks digital signatures, batch can overwrite your original PDFs), 7 Medium (weak random password, security protections off in the main window, a testing back door in the installed app, mixed-orientation printing, background tabs not auto-saved, spreadsheet formula injection in CSV exports, Portuguese-only messages in the English and Spanish app) and 6 Low (for example, a crash of the PDF worker closes every tab; the installer is unsigned).

A. Fix the 3 High and the 7 Medium ones; put the 6 Low ones on the ideas list (recommended)
B. Fix only the 3 High ones
C. Fix all 16
D. Not yet defined
X. Other (please specify)

[Answer]: A. Fix the 3 High and the 7 Medium ones; put the 6 Low ones on the ideas list (recommended)

## Q2. [Product owner] What happens when you save a PDF that has a digital signature

Today every save rewrites the whole file, which quietly breaks any digital signature in it, and the signature check can then wrongly say the file was tampered with.

A. Keep signatures valid by adding changes to the end of the file instead of rewriting it, and warn clearly before any change that would break a signature (recommended)
B. Only warn before saving that the signatures will stop being valid
C. Leave it as it is
D. Not yet defined
X. Other (please specify)

[Answer]: A. Keep signatures valid by adding changes to the end of the file instead of rewriting it, and warn clearly before any change that would break a signature (recommended)

## Q3. [Product owner] Batch processing when the output folder is the same as the source folder

Today batch processing can overwrite your original PDFs with no warning.

A. Never overwrite an original: if a file with the same name exists, save the result with a suffix (for example `report (processed).pdf`) (recommended)
B. Ask before overwriting each file
C. Refuse to start when the output folder is the same as a source folder
D. Not yet defined
X. Other (please specify)

[Answer]: A. Never overwrite an original: if a file with the same name exists, save the result with a suffix (for example `report (processed).pdf`) (recommended)

## Q4. [Product owner] The old internal name "papiro"

Inside the code the app is still called "papiro" (Portuguese for papyrus) in many places: names in the code, settings saved on users' computers, and the installer's Windows identity (`local.papiro.pdf`). Changing the installer identity would make Windows treat the next version as a different program, so updates would not replace the old one.

A. Rename "papiro" to "papyrus" in code names and saved settings (keeping old saved settings readable), but keep the installer's Windows identity and package name unchanged (recommended)
B. Leave every "papiro" name alone; rename only Portuguese words
C. Rename everything, including the installer identity
D. Not yet defined
X. Other (please specify)

[Answer]: A. Rename "papiro" to "papyrus" in code names and saved settings (keeping old saved settings readable), but keep the installer's Windows identity and package name unchanged (recommended)

## Q5. [Product owner] Which documents to write for contributors (select all that apply)

All in English first, with a Brazilian Portuguese version, as agreed.

A. The core set: a contributing guide (set up, build, test, how to send a pull request), an architecture guide (how the app is built and how its parts talk), a release checklist, and an updated README development section (recommended)
B. Community files: a security policy (how to report a vulnerability), a code of conduct, and templates for GitHub issues and pull requests (recommended)
C. A licence notice for the bundled OCR models and libraries (recommended)
D. None of these
X. Other (please specify)

[Answer]: A, B, C

## Q6. [Release engineer] How long the automatic checks on a pull request may take

Some tests run real text recognition and are slow on GitHub's machines. A time limit decides whether those tests run in every check or separately.

A. Up to about 20 minutes per pull request (recommended)
B. Up to about 10 minutes, even if the slow tests must move to a separate run
C. No limit
D. Not yet defined
X. Other (please specify)

[Answer]: A. Up to about 20 minutes per pull request (recommended)

## Consolidated Summary Confirmation

- Bugs fixed this round: the 3 High and 7 Medium problems from the code review; the 6 Low ones go on the ideas list (Q1)
- Saving a signed PDF: changes are added to the end of the file so signatures stay valid, with a clear warning before any change that would break a signature (Q2)
- Batch processing never overwrites an original: a same-named result is saved with a suffix such as "(processed)" (Q3)
- "papiro" is renamed to "papyrus" in code names and saved settings, with old saved settings still readable; the installer's Windows identity and package name stay unchanged (Q4)
- Documents: contributing guide, architecture guide, release checklist, updated README development section, security policy, code of conduct, GitHub issue and pull request templates, and a licence notice for the bundled models and libraries; English first with a Brazilian Portuguese version (Q5)
- Pull request checks finish within about 20 minutes (Q6)

Does this all look correct before I generate the artifact?

- Looks correct
- Request changes

[Answer]: Looks correct
