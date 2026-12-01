# Unit Dependencies — PapyrusPDF Engineering Review

Topology only, built from `unit-of-work.md`, `inception/domain-design/components.md` and `inception/domain-design/decisions.md`, and from `inception/requirements-analysis/requirements.md`. A unit depends on every unit whose code or tests it needs to build or pass.

## Dependency DAG

- U1 u1-contributor-docs depends on nothing.
- U2 u2-ci-and-style-tools depends on nothing.
- U3 u3-formatting-pass depends on U2 (the formatter and linter configuration it applies).
- U4 u4-recovery-and-batch-safety depends on U3 (its code must pass the blocking style check and is written on the formatted code).
- U5 u5-signed-pdf-save depends on U3 (same reason).
- U6 u6-security-hardening depends on U3 (same reason).
- U7 u7-print-and-localised-text depends on U3 (same reason).
- U8 u8-file-splits depends on U4, U5, U6 and U7 (it moves the code they change; splitting first would leave their changes to be redone, and their regression tests must already exist to prove the split changes nothing).
- U9 u9-english-renaming depends on U8 (it renames inside the split modules and the new components).
- U10 u10-docs-refresh depends on U1 and U9 (it updates U1's documents for the finished names and scripts).

```mermaid
graph TD
  U3[u3-formatting-pass] --> U2[u2-ci-and-style-tools]
  U4[u4-recovery-and-batch-safety] --> U3
  U5[u5-signed-pdf-save] --> U3
  U6[u6-security-hardening] --> U3
  U7[u7-print-and-localised-text] --> U3
  U8[u8-file-splits] --> U4
  U8 --> U5
  U8 --> U6
  U8 --> U7
  U9[u9-english-renaming] --> U8
  U10[u10-docs-refresh] --> U1[u1-contributor-docs]
  U10 --> U9
```

<!-- Text fallback: arrows point from a unit to the unit it depends on. u3 depends on u2; u4, u5, u6 and u7 each depend on u3; u8 depends on u4, u5, u6 and u7; u9 depends on u8; u10 depends on u1 and u9. u1 and u2 depend on nothing. -->

## Integration Points

| Between | What is shared | How |
|---|---|---|
| U2 → U3 | formatter and linter configuration, CI lint step | U3 applies the configuration and flips the lint step to blocking |
| U3 → U4–U7 | formatted code base, blocking style check | every later pull request must pass it |
| U4 → U8 | RecoveryStore, batch naming code | moved but not changed by the split |
| U5 → U8 | signed-save policy and rewriting-action list in the engine | moved but not changed by the split |
| U6 → U8, U9 | EngineActionContract, test build variant | U8 keeps the contract complete after the facade split; U9 renames the hook's environment variables |
| U7 → U8 | localised engine text and new i18n keys | U8 splits the dictionaries per language |
| U8 → U9 | the split module layout | U9 renames within it |
| U1, U9 → U10 | documents and the final names and scripts | U10 updates documents to match |

## Parallel Development Opportunities

- U1 and U2 have no edge between them.
- U4, U5, U6 and U7 have no edges between them.
- Several topological orderings are valid. The owner chose to build one unit at a time (UQ4), because U4–U7 edit some of the same files (core.ts, main/index.ts, state.tsx) and would clash when merged.

## Walking Skeleton

Not applicable: the team practice is skeleton off (the app already runs end to end), so no unit is shaped as an integrated slice.

## Edge Block

```yaml
units:
  - name: u1-contributor-docs
    kind: spec
    depends_on: []
  - name: u2-ci-and-style-tools
    kind: packaging
    depends_on: []
  - name: u3-formatting-pass
    kind: packaging
    depends_on: [u2-ci-and-style-tools]
  - name: u4-recovery-and-batch-safety
    kind: service
    depends_on: [u3-formatting-pass]
  - name: u5-signed-pdf-save
    kind: library
    depends_on: [u3-formatting-pass]
  - name: u6-security-hardening
    kind: service
    depends_on: [u3-formatting-pass]
  - name: u7-print-and-localised-text
    kind: library
    depends_on: [u3-formatting-pass]
  - name: u8-file-splits
    kind: library
    depends_on: [u4-recovery-and-batch-safety, u5-signed-pdf-save, u6-security-hardening, u7-print-and-localised-text]
  - name: u9-english-renaming
    kind: library
    depends_on: [u8-file-splits]
  - name: u10-docs-refresh
    kind: spec
    depends_on: [u1-contributor-docs, u9-english-renaming]
```
