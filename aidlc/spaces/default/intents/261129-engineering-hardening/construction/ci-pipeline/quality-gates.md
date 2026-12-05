# Quality Gates

Upstream: `code-summary` of U1 to U10, `build-and-test-summary`, `test-results` (`build-test-results`).

## Before a Merge (automatic, blocking)

| Gate | Command | Passes when |
|---|---|---|
| Install | `npm ci` | exit 0 |
| Types | `npm run typecheck` | exit 0 |
| Style | `npm run lint` | no error and no warning |
| Format | `npm run format:check` | nothing to change |
| Tests | `npm run test:coverage` | every test passes, within 8 minutes; coverage is reported, with no minimum |
| Build | `npm run build` | exit 0 |

The tests carry the project's own rules: file size (550 lines), English names, documents in both languages, allowed engine actions, sandboxed windows, the workflows themselves.

## Before a Merge (warning only)

| Gate | Command |
|---|---|
| Security audit | `npm audit --audit-level=high` (today: 6 moderate, none high) |

## Before a Release (by hand, docs/RELEASING.md)

| Gate | Command |
|---|---|
| Published build without the test hook | `npm run dist` runs `node build/check-no-test-hook.ts` and stops |
| Click-through on the packaged test build | `npm run dist:e2e`, `npm run e2e:dist` |
| Installer opened once by hand | the person |

## Match with Build and Test

Every build and test command in test-results.md is a gate above. The click-through commands are release gates, by the team's decision (Q6).

## What the Person Must Switch On

Branch protection on `main` with the check "Check (Windows, Node 24)", squash merging only, private vulnerability reporting and Dependabot alerts (CONTRIBUTING.md, "Maintainer settings"). Until then the check informs and does not block.
