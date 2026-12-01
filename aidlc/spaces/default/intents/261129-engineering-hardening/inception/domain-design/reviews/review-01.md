## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-11-29T13:44:54Z
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | aidlc/spaces/default/intents/261129-engineering-hardening/inception/domain-design/components.md > PdfEngineCore behaviour, RendererState behaviour, ADR-006 | The signed-document save policy is split with no owner or interface. PdfEngineCore "reports which actions need a full rewrite", but RendererState and RendererFeatureCommands show the warning. The list of rewriting actions lives in prose in ADR-006. EngineActionContract carries no field for it, and EngineAction has only name, argumentTypes and resultType. Two copies of the list can drift, and this is exactly the "list must be kept current" risk ADR-006 names. | Add a per-action "rewrites signed file" flag to EngineAction. Have PdfEngineCore and the renderer read that one flag. Add a short note on how a renderer learns that a document is signed (PdfDocument.hasSignatures is exposed through which action). | New |
| R-02 | Major | aidlc/spaces/default/intents/261129-engineering-hardening/inception/domain-design/components.md > EngineActionContract; decisions.md ADR-002 | The contract is said to list "every public PdfEngine method", with PdfEngineCore as its dependency. TypeScript types cannot be listed at run time, so the worker's allow-list must be a hand-written runtime array. The design does not say how a new method is kept in sync with it (for example a compile-time check that the array covers the class). It also does not say that the renderer imports the contract as type-only, so mupdf is not bundled into the renderer. Without this, the "one place to change" and "private methods unreachable" claims are not guaranteed. | State that the contract is a runtime list plus a compile-time completeness check against the facade, and that the renderer only imports its types. Add the check to the TestSuite or type-check duties. | New |
| R-03 | Minor | aidlc/spaces/default/intents/261129-engineering-hardening/inception/domain-design/components.md > EngineSession.language, EngineWorker behaviour, ADR-009 | The language is passed per session, and the text says language changes apply to new operations. No action in the design updates an already open session when the user switches language. Open documents would keep the old language. | Define a set-language action in EngineActionContract, or pass the language with each call. | New |
| R-04 | Minor | aidlc/spaces/default/intents/261129-engineering-hardening/inception/domain-design/components.md > TestSuite, BuildTooling, CiWorkflows | The click-through tests need the test build variant (BuildVariant, ADR-004). TestSuite lists no dependency on BuildTooling, so the coupling is hidden, and CiWorkflows alone joins the two. | Add TestSuite depends_on BuildTooling (with the matching dependents entry), or state the coupling explicitly. | New |
| R-05 | Minor | aidlc/spaces/default/intents/261129-engineering-hardening/inception/domain-design/components.md > opening paragraph | The text says "18 existing building blocks" and "6 are new", but it names 5 new components. The catalogue holds 20 existing and 5 new, 25 in total. | Correct the counts. | New |
| R-06 | Minor | aidlc/spaces/default/intents/261129-engineering-hardening/inception/domain-design/decisions.md > ADR-003 | Legacy values are never deleted and the new key is only copied once. After a user edits a setting in 1.1, the old key goes stale. A downgrade to 1.0.2 then silently restores old values, which contradicts the claim "downgrading still finds the old values". | Say that a downgrade restores the old value from the time of migration, or write both keys for a transition period. | New |
| R-07 | Minor | aidlc/spaces/default/intents/261129-engineering-hardening/inception/domain-design/components.md > Assumptions & Open Questions (sandbox) | Source check: src/preload/index.ts imports only electron (contextBridge, ipcRenderer, webUtils) and a type-only shared module. webUtils.getPathForFile is available in a sandboxed preload. The sandbox assumption therefore looks likely to hold. The remaining risk is the preload bundle format (it must be a single CommonJS file) in electron-vite. | Note the single-file CommonJS preload requirement in ADR-005 so the sandbox attempt is not misjudged. | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| (none listed for this stage) | n/a | I checked by hand that names are unique, references are declared, depends_on and dependents are symmetric, entity ownership is single, and the graph is acyclic. Infrastructure appears only under external_dependencies. All of these hold. |

### Summary

The component graph is well formed and acyclic, the ADRs carry Context, Decision, Consequences, at least two alternatives and Security notes, and the new boundaries are sound. Two Major gaps should be settled before approval: the signed-document rewrite list has no single owner, and the engine allow-list has no sync mechanism with the facade. Both are within the READY limit of two, and a developer could fix them during Functional Design.
