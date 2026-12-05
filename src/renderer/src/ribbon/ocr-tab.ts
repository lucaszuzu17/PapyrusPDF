import type { Tab } from "./ribbon-types.ts";

export const ocrTab: Tab = {
  id: "ocr",
  labelKey: "tab.ocr",
  groups: [
    { labelKey: "grp.ocrLangPrec", cmds: ["ocrlang", "ocropts"] },
    {
      labelKey: "grp.ocrRun",
      cmds: [
        { id: "ocr1", labelKey: "cmd.ocr1", icon: "ocr", needsDoc: true, run: (a) => a.runOcr([a.page]) },
        {
          id: "ocrScan",
          labelKey: "cmd.ocrScan",
          icon: "ocrAll",
          needsDoc: true,
          enabled: (a) => a.scanned.length > 0,
          run: (a) => a.runOcr("scanned"),
          titleKey: "cmd.ocrScan.tip",
        },
        {
          id: "ocrAll",
          labelKey: "cmd.ocrAll",
          icon: "ocrAll",
          needsDoc: true,
          run: (a) => a.runOcr(Array.from({ length: a.doc!.info.pageCount }, (_, i) => i)),
        },
      ],
    },
  ],
};
