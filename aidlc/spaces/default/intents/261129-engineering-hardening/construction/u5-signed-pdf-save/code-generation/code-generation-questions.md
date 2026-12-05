# Code Generation Plan Approval

AI-DLC writes this file when it asks you to approve the plan. To answer here
instead of in chat, write your answer after `[Answer]:` and tell me in chat when you are done.

## Plan Approval

Approve the code plan for u5-signed-pdf-save?

- Builds: saving a digitally signed PDF keeps its signatures valid (changes are appended instead of rewriting the file), a warning with Cancel before any action that would break a signature, and sign...
- Touches: new src/shared/signature-policy.ts (the one list of rewriting actions), src/engine/sign.ts (detect signatures), src/engine/core.ts (incremental save, rewrite tracking), new src/renderer/sr...
- Tests: 2 new test files with about 14 tests, the signature-breaking save regression written first and shown failing before its fix

Full plan: aidlc/spaces/default/intents/261129-engineering-hardening/construction/u5-signed-pdf-save/code-generation/code-generation-plan.md
Test instructions: aidlc/spaces/default/intents/261129-engineering-hardening/construction/u5-signed-pdf-save/code-generation/unit-test-instructions.md

[Approval Fingerprint]: sha256:v3:e01186ca7c5df06d847a1b85a1d2c7da8c02494fa5791231883e7225324a7304
[Planned Source]: 11cda476bdf33d77edc51dfe1524c147cc93980ea6fbea9dd67f80a916dccd65

- A. Approve Plan
- B. Request Changes
- C. I'll edit the files

[Answer]: A. Approve Plan
