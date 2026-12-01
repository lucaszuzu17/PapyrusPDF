# Requirement-to-Unit Map — PapyrusPDF Engineering Review

No user stories were produced in this plan, so rows are keyed by the functional sub-requirements in `inception/requirements-analysis/requirements.md`. Units are defined in `unit-of-work.md`; components in `inception/domain-design/components.md`.

| Requirement | Unit ID | Directory |
|---|---|---|
| FR1.1 | U1; U10 | u1-contributor-docs; u10-docs-refresh |
| FR1.2 | U1; U10 | u1-contributor-docs; u10-docs-refresh |
| FR1.3 | U1; U10 | u1-contributor-docs; u10-docs-refresh |
| FR1.4 | U1; U10 | u1-contributor-docs; u10-docs-refresh |
| FR1.5 | U1 | u1-contributor-docs |
| FR1.6 | U1 | u1-contributor-docs |
| FR1.7 | U1 | u1-contributor-docs |
| FR1.8 | U1 | u1-contributor-docs |
| FR1.9 | U1; U10 | u1-contributor-docs; u10-docs-refresh |
| FR2.1 | U2 | u2-ci-and-style-tools |
| FR2.2 | U2 | u2-ci-and-style-tools |
| FR2.3 | U2 | u2-ci-and-style-tools |
| FR2.4 | U2 | u2-ci-and-style-tools |
| FR2.5 | U2 | u2-ci-and-style-tools |
| FR2.6 | U2 | u2-ci-and-style-tools |
| FR2.7 | U1 | u1-contributor-docs |
| FR3.1 | U2 | u2-ci-and-style-tools |
| FR3.2 | U2 | u2-ci-and-style-tools |
| FR3.3 | U2 | u2-ci-and-style-tools |
| FR3.4 | U3 | u3-formatting-pass |
| FR3.5 | U3 | u3-formatting-pass |
| FR3.6 | U2 | u2-ci-and-style-tools |
| FR4.1 | U8 | u8-file-splits |
| FR4.2 | U8 | u8-file-splits |
| FR5.1 | U9 | u9-english-renaming |
| FR5.2 | U9 | u9-english-renaming |
| FR5.3 | U9 | u9-english-renaming |
| FR5.4 | U9 | u9-english-renaming |
| FR5.5 | U9 | u9-english-renaming |
| FR5.6 | U9 | u9-english-renaming |
| FR5.7 | U9 | u9-english-renaming |
| FR5.8 | U9 | u9-english-renaming |
| FR6.1 | U4 | u4-recovery-and-batch-safety |
| FR6.2 | U5 | u5-signed-pdf-save |
| FR6.3 | U4 | u4-recovery-and-batch-safety |
| FR6.4 | U6 | u6-security-hardening |
| FR6.5 | U6 | u6-security-hardening |
| FR6.6 | U6 | u6-security-hardening |
| FR6.7 | U7 | u7-print-and-localised-text |
| FR6.8 | U4 | u4-recovery-and-batch-safety |
| FR6.9 | U6 | u6-security-hardening |
| FR6.10 | U7 | u7-print-and-localised-text |
| FR7.1 | U1 | u1-contributor-docs |
| FR8.1 | U2 | u2-ci-and-style-tools |

## Cross-Cutting Rows

- FR1.1–FR1.4 and FR1.9 span U1 (first versions) and U10 (refresh after the code changes).
- The non-functional requirements apply to every code unit: NFR3 (no regressions) and NFR7 (test quality) to U3–U9; NFR6 (lint clean, files under about 500 lines) is reached by U3 and U8 and then held; NFR1 (check duration) is set in U2; NFR4 (no data loss on upgrade) by U4 and U9; NFR5 (security) by U6; NFR9 (docs in sync) by U1 and U10.

## Implementation Order Within Each Unit

- U2: baseline first, then the linter compatibility check, then configuration, then workflows.
- U4–U7: for each fix, the failing regression test first, then the fix (team practices).
- U8: one large file at a time, running the full suite after each.
- U9: comments, then test titles and files, then internal labels, then protocol values, then saved names with migration.

## Coverage Verification

- All 44 functional sub-requirements are assigned to at least one unit.
- Every unit has at least one row: U1 (9), U2 (11), U3 (2), U4 (3), U5 (1), U6 (4), U7 (2), U8 (2), U9 (8), U10 (5).
