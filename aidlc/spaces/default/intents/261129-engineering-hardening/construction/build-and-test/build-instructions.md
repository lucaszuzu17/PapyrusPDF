# Build Instructions

Upstream: the `code-generation-plan`, `unit-test-instructions` and `code-summary` of Units U1 to U10.

## Prerequisites

- Windows 10 or 11, 64-bit; Node.js 24.2 or later; Git. About 1.2 GB of disk. Internet for the first `npm ci` only.
- No environment variables, services or secrets are needed.

## Install

```
npm ci
```

Expected: exit 0. Warnings about deprecated packages, 6 moderate vulnerabilities (build tools only) and the `onnxruntime-node` install script are normal.

## Build

| Command | Result |
|---|---|
| `npm run typecheck` | no output after the header, exit 0 |
| `npm run lint` and `npm run format:check` | "No fixes applied", exit 0 |
| `npm run build` | bundles in `out/` |
| `node build/check-no-test-hook.ts` | "No test hook in …" |
| `npm run build:e2e` | test build in `out-test/` |
| `npm run dist:e2e` | packaged test build in `dist-test/win-unpacked` (never published) |
| `npm run dist` | the installer, `dist/PapyrusPDF-Setup-<version>.exe` (release only) |

## Troubleshooting

- `Cannot find package 'mupdf'`: run `npm ci`.
- `npm ci` cannot remove files: another process (often a test run left open) holds them; close it and run again.
- `npm run test:coverage` does not end: it sometimes hangs in test/ocr-neural.test.ts while the computer is busy. Stop it, close other work and run it again.
- A click-through scenario fails at random positions: the mouse was moved over the test window. Run it again without touching the mouse.
