# Releasing PapyrusPDF

> Leia em português: [RELEASING.pt-BR.md](RELEASING.pt-BR.md)

A release of PapyrusPDF is a Windows installer, `PapyrusPDF-Setup-<version>.exe`, published on [GitHub Releases](https://github.com/lucaszuzu17/PapyrusPDF/releases). There are no servers, so there is no staging or production environment. Releases are made by hand, by the owner, following this checklist.

See also: [CONTRIBUTING.md](../CONTRIBUTING.md) for the everyday workflow and [ARCHITECTURE.md](ARCHITECTURE.md) for how the installer is built.

## Before you start

- You need a Windows 10 or 11 x64 machine with Node.js 24.2 or later and Git, set up as in [CONTRIBUTING.md](../CONTRIBUTING.md).
- Versions follow Semantic Versioning (`MAJOR.MINOR.PATCH`). Git tags are `vX.Y.Z`.
- The owner's decision to publish is the release approval. There is no automated release workflow.

## Release checklist

1. **Release only from `main`, after its checks are green.** Update your copy with `git switch main` and `git pull`, and check on GitHub that the latest commit on `main` has a green check.
2. **Raise the version and write the changelog.** On a branch named `chore/release-vX.Y.Z`, run `npm version X.Y.Z --no-git-tag-version` (it sets the version in `package.json` and `package-lock.json`), change the version badge and the installer name in `README.md`, in both languages, and add a `CHANGELOG.md` entry in Keep a Changelog style. Open a pull request titled `chore(release): vX.Y.Z`, squash-merge it once the checks are green, then run `git switch main` and `git pull` again.
3. **Build the installer on Windows.** Run `npm ci`, then `npm run dist`. The installer appears as `dist/PapyrusPDF-Setup-X.Y.Z.exe`, and the unpacked app as `dist/win-unpacked/`. Before packaging, the command checks that the build has no click-through test hook, and stops if it finds one.
4. **Run the smoke test.** Run `npm run dist:e2e`, then `npm run e2e:dist`. The first packages the test build into `dist-test/`: the same source plus the test hook, never published. The second runs the click-through tests against it. They need the mouse and keyboard left alone (see "Click-through tests" in [CONTRIBUTING.md](../CONTRIBUTING.md)). If it fails, stop the release (see "If a check fails").
5. **Launch the published installer once by hand.** Install `dist/PapyrusPDF-Setup-X.Y.Z.exe`, start PapyrusPDF from the Start menu, open a PDF, make an edit, save it, open the print dialog, and close the app. This step exists because the smoke test runs against the test build and not against the installer users download (ADR-004).
6. **Tag and publish.** Run `git tag vX.Y.Z` and `git push origin vX.Y.Z`. On GitHub, create a release from that tag, paste the `CHANGELOG.md` entry as the notes, attach `PapyrusPDF-Setup-X.Y.Z.exe`, and publish it as the latest release.

## If a check fails

- If `npm run dist`, `npm run dist:e2e`, `npm run e2e:dist` or the manual launch fails, do not tag and do not publish.
- Fix the problem in a normal pull request (a bug fix starts with a failing regression test), then start the checklist again from step 1. Keep the same version number if nothing was published.
- The click-through test screenshots in `test/e2e-out/` help to see where it failed.

## Rollback

Earlier releases stay published on GitHub Releases, so users can always go back to the previous installer. The installer keeps app data on uninstall (`deleteAppDataOnUninstall: false`), so recent files, settings and the saved signature survive a reinstall. A user who goes back to 1.0.2 finds them as they were at the upgrade, under the old names (see "Data on the user's computer" in [ARCHITECTURE.md](ARCHITECTURE.md)); changes made after the upgrade stay in the newer version, except for what was deleted, which stays deleted.

For a bad release:

1. On GitHub Releases, open the previous good release and mark it as the latest release, so the bad one loses the "Latest" mark.
2. Edit the notes of the bad release to say what is wrong and link to the previous release, so users know which installer to use.
3. Fix the problem in a pull request and publish a new version (usually the next patch version) with this checklist. Do not reuse or move a published tag.

## Not automated yet

These items are on the ideas list (label `idea`, see [CONTRIBUTING.md](../CONTRIBUTING.md)) and are not part of releases today:

- Code signing of the installer. Without it, Windows SmartScreen warns users on first run.
- Automatic updates (they would add a network connection, which the offline rule forbids, so they need the owner's decision first).
- An automated release workflow on version tags.
- Published checksums for the installer.
