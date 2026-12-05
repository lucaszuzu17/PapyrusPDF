import { engine } from "../api.ts";
import { flattenPdf, sanitizeMetadata } from "../features/optimize.ts";
import { protect, unprotect } from "../features/protect.ts";
import { smartRedact } from "../features/redact.ts";
import type { Tab } from "./ribbon-types.ts";

export const protectTab: Tab = {
  id: "protect",
  labelKey: "tab.protect",
  groups: [
    {
      labelKey: "grp.password",
      cmds: [
        {
          id: "lock",
          labelKey: "cmd.lock",
          icon: "lock",
          needsDoc: true,
          run: protect,
          titleKey: "cmd.lock.tip",
        },
        {
          id: "unlock",
          labelKey: "cmd.unlock",
          icon: "unlock",
          needsDoc: true,
          enabled: (a) => !!a.doc?.info.encrypted,
          run: unprotect,
          titleKey: "cmd.unlock.tip",
        },
      ],
    },
    {
      labelKey: "grp.integrity",
      cmds: [
        {
          id: "flat",
          labelKey: "cmd.flat",
          icon: "flatten",
          needsDoc: true,
          run: flattenPdf,
          titleKey: "cmd.flat.tip",
        },
        {
          id: "sanit",
          labelKey: "cmd.sanit",
          icon: "sanitize",
          needsDoc: true,
          run: sanitizeMetadata,
          titleKey: "cmd.sanit.tip",
        },
      ],
    },
    {
      labelKey: "grp.redaction",
      cmds: [
        { id: "red", labelKey: "cmd.red", icon: "redact", tool: "redact", needsDoc: true, titleKey: "cmd.red.tip" },
        {
          id: "sred",
          labelKey: "cmd.sred",
          icon: "smartRedact",
          needsDoc: true,
          run: smartRedact,
          titleKey: "cmd.sred.tip",
        },
        {
          id: "redApply",
          labelKey: "cmd.redApply",
          icon: "apply",
          needsDoc: true,
          run: async (a) => {
            const ok = await a.ask({
              kind: "confirm",
              title: a.t("ribbon.applyRedTitle"),
              message: a.t("ribbon.applyRedMsg"),
            });
            if (ok === null) return;
            const r = await a.task(a.t("common.applying"), () => engine.applyAllRedactions());
            if (r) {
              await a.mutate("…", async () => r.info);
              a.notify(r.pages ? a.t("ribbon.applyRedDone", { n: r.pages }) : a.t("ribbon.applyRedNone"));
            }
          },
        },
      ],
    },
  ],
};
