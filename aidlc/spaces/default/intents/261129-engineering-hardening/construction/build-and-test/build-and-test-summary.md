# Build and Test Summary

## Status

- **Build:** passes. **Tests:** 242 of 242; click-through 5 of 5 on the plain and on the packaged test build.
- **Upstream read:** the `code-generation-plan`, `unit-test-instructions` and `code-summary` of U1 to U10.

## Test Types

- Unit and integration tests: per Unit (unit-test-instructions) and integration-test-instructions.md.
- Click-through tests in the real Electron window (Chromium), in Portuguese.
- Performance and security instruction files are not part of the Standard strategy; the security requirements (NFR5) have their own tests in U6 and U8.

## Coverage Expectations

- No minimum this round (team practice Q5). Measured: 94.79% lines, 81.97% branches, 92.92% functions on the whole project.

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| TC-REG | Testing Contract, scope floor | a regression test for each bug, failing first | U4 to U7 and the repairs record the failing runs | code-summary.md of U4 to U10 | build-and-test | Met |
| TC-GREEN | Testing Contract, scope floor | the existing suite stays green | 242 of 242; the 80 tests of 1.0.2 are among them (titles in English) | test-results.md | build-and-test | Met |
| TC-COV | Testing Contract, team note Q5 | coverage reported, no minimum | 94.79% lines reported | test-results.md | build-and-test | Met |
| TC-E2E | Testing Contract, team note Q6 | click-through on demand and on the packaged build | 5 of 5 and 5 of 5, real Electron window | test-results.md | build-and-test | Met |
| TC-CI | Testing Contract, team note Q7 | tests run on every pull request | CI Pipeline, later in this plan, sets up CI to run these tests before merge | – | ci-pipeline | N/A |
| NFR1 | requirements.md | pull request check within about 20 minutes | CI Pipeline, later in this plan, sets up CI to run these tests before merge; locally the same steps take under 2 minutes | – | ci-pipeline | N/A |
| NFR2 | requirements.md | no network connection or telemetry added | no network call in src/; conversion windows still block http, https, ws and wss; no new run-time library | search of src/, U6 and U10 summaries | build-and-test | Met |
| NFR3 | requirements.md | no behaviour regression | baseline tests pass; click-through 5 of 5; U8 and U9 comparisons | test-results.md, U8 and U9 code-summary.md | build-and-test | Met |
| NFR4 | requirements.md | upgrade from 1.0.2 keeps recents, settings, signature, drafts | tests with the names and values 1.0.2 writes, and one click-through check; no real 1.0.2 profile was used | test/settings-migration.test.ts, test/recovery.test.ts, test/e2e/features-case.mjs | build-and-test | Met |
| NFR5 | requirements.md | secure passwords, no outside code, checked channels | tests pass; the published build has no hook; sandbox on | U6 tests, hook checker | build-and-test | Met |
| NFR6 | requirements.md | lint and format clean, files about 500 lines | 0 findings; largest 534 lines except the translations | npm run lint, test/file-size.test.ts | build-and-test | Met |
| NFR7 | requirements.md | happy path and two edge cases per new test file | checked Unit by Unit in the reviews; signed-drafts and restore-drafts by the lead | reviews/review-01.md of each Unit | build-and-test | Met |
| NFR8 | requirements.md | Windows 10/11 x64, Node 24.2 or later | run on Windows 11 and Node 24.22.3; `engines` says `>=24.2`; Windows 10 was not tried | package.json, test-results.md | build-and-test | Met |
| NFR9 | requirements.md | English and Portuguese documents in step | 11 of 11 document tests | test/docs.test.ts | build-and-test | Met |

## Readiness

- **Build-ready:** yes. **Test-ready:** yes.
- **Release-ready:** not yet. Before a release: the work committed and through a pull request with a green check, one print of a mixed document on a real printer, and the installer opened by hand (docs/RELEASING.md).

## Known Limitations and Outstanding Items

- Fixes 1 and 3 in test-results.md (signed saves, large signed files) had no independent review.
- "Known gaps" in docs/ARCHITECTURE.md lists what is known not to work as it should.
- The check on GitHub ran first on pull request 1 (2026-12-01) and passed in 1 min 46 s.
