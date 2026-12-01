# Cross-Unit Traceability

## Verdict

**Pass.** Every requirement of this work is covered; nothing is uncovered or handed off. Source: `aidlc engine sensor-traceability --stage build-and-test`, after two corrections to the Units' records (not to the code): U2 named biome.json, and the file is biome.jsonc; the non-functional requirements were in no Unit's record and are now in U10's.

## Coverage

| ID | Built in | Target file |
|---|---|---|
| FR1.1 | U1, U10 | CONTRIBUTING.md |
| FR1.2 | U1, U10 | docs/ARCHITECTURE.md |
| FR1.3 | U1, U10 | docs/RELEASING.md |
| FR1.4 | U1, U10 | README.md |
| FR1.5 | U1 | SECURITY.md |
| FR1.6 | U1 | CODE_OF_CONDUCT.md |
| FR1.7 | U1 | .github/pull_request_template.md |
| FR1.8 | U1 | NOTICE |
| FR1.9 | U1, U10 | test/docs.test.ts |
| FR2.1, FR2.2, FR2.4 | U2 | .github/workflows/ci.yml |
| FR2.3 | U2 | package.json |
| FR2.5 | U2 | .github/dependabot.yml |
| FR2.6 | U2 | .github/workflows/e2e.yml |
| FR2.7 | U1 | CONTRIBUTING.md |
| FR3.1, FR3.2, FR3.6 | U2 | biome.jsonc |
| FR3.3 | U2 | .editorconfig |
| FR3.4 | U3 | .github/workflows/ci.yml |
| FR3.5 | U3 | biome.jsonc |
| FR4.1 | U8 | test/file-size.test.ts |
| FR4.2 | U8 | src/engine/core.ts |
| FR5.1, FR5.8 | U9 | test/english-names.test.ts |
| FR5.2 | U9 | test/run-e2e.mjs |
| FR5.3 | U9 | src/engine/types.ts |
| FR5.4 | U9 | src/preload/index.ts |
| FR5.5 | U9 | src/shared/settings-migration.ts |
| FR5.6 | U9 | src/engine/topics/decorate.ts |
| FR5.7 | U9 | src/engine/watermarks.ts |
| FR6.1 | U4 | src/main/recovery-store.ts |
| FR6.2 | U5 | src/engine/core.ts |
| FR6.3 | U4 | src/main/batch-output.ts |
| FR6.4 | U6 | src/shared/random-password.ts |
| FR6.5 | U6 | src/shared/engine-actions.ts |
| FR6.6 | U6 | src/main/test-hook.ts |
| FR6.7 | U7 | src/main/print-layout.ts |
| FR6.8 | U4 | src/renderer/src/autosave.ts |
| FR6.9 | U6 | src/shared/csv.ts |
| FR6.10 | U7 | src/engine/core.ts |
| FR7.1 | U1 | .github/ISSUE_TEMPLATE/feature_idea.md |
| FR8.1 | U2 | test/tooling.test.ts |
| NFR1 | U2, U10 | .github/workflows/ci.yml |
| NFR2 | U10 | src/main/index.ts |
| NFR3 | U10 | test/e2e.mjs |
| NFR4 | U10 | src/shared/settings-migration.ts |
| NFR5 | U10 | src/shared/engine-actions.ts |
| NFR6 | U10 | test/file-size.test.ts |
| NFR7 | U10 | test/signed-drafts.test.ts |
| NFR8 | U10 | package.json |
| NFR9 | U10 | test/docs.test.ts |

## Uncovered

- None.
