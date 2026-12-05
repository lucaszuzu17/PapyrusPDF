import { comparePdf, cycleReadMode } from "../features/view.ts";
import { tts } from "../tts.ts";
import type { Tab } from "./ribbon-types.ts";

export const viewTab: Tab = {
  id: "view",
  labelKey: "tab.view",
  groups: [
    {
      labelKey: "grp.viewLayout",
      cmds: [
        {
          id: "vOne",
          labelKey: "app.onePage",
          icon: "onePage",
          needsDoc: true,
          on: (a) => a.layout === "single",
          run: (a) => a.setLayout("single"),
        },
        {
          id: "vTwo",
          labelKey: "cmd.two",
          icon: "twoPages",
          needsDoc: true,
          on: (a) => a.layout === "double",
          run: (a) => a.setLayout("double"),
          titleKey: "cmd.two.tip",
        },
        {
          id: "vFull",
          labelKey: "cmd.full",
          icon: "fullscreen",
          needsDoc: true,
          run: (a) => a.toggleFullScreen(true),
          titleKey: "cmd.full.tip",
        },
      ],
    },
    {
      labelKey: "grp.viewZoom",
      cmds: [
        {
          id: "vZOut",
          labelKey: "cmd.zoomOut",
          icon: "zoomOut",
          needsDoc: true,
          run: (a) => a.setZoom((z) => z / 1.2),
        },
        { id: "vZIn", labelKey: "cmd.zoomIn", icon: "zoomIn", needsDoc: true, run: (a) => a.setZoom((z) => z * 1.2) },
        { id: "vFit", labelKey: "cmd.fit", icon: "fitWidth", needsDoc: true, run: (a) => a.fitWidth() },
      ],
    },
    {
      labelKey: "grp.viewRead",
      cmds: [
        {
          id: "vRead",
          labelKey: "cmd.readMode",
          icon: "readMode",
          needsDoc: true,
          on: (a) => a.readMode !== "normal",
          run: cycleReadMode,
          titleKey: "cmd.readMode.tip",
        },
        {
          id: "vTts",
          labelKey: "cmd.tts",
          icon: "speak",
          needsDoc: true,
          on: () => tts.snapshot().active,
          run: (a) => {
            if (tts.snapshot().active) tts.stop();
            else tts.start(a.page, a.doc!.info.pageCount, a.goTo, a.lang);
          },
          titleKey: "cmd.tts.tip",
        },
      ],
    },
    {
      labelKey: "grp.viewCompare",
      cmds: [
        {
          id: "vCmp",
          labelKey: "cmd.compare",
          icon: "compare",
          needsDoc: true,
          run: comparePdf,
          titleKey: "cmd.compare.tip",
        },
      ],
    },
  ],
};
