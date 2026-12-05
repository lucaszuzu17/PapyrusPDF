import { batchProcess } from "../features/batch.ts";
import { fromHtmlOrMarkdown } from "../features/convert.ts";
import { compress } from "../features/optimize.ts";
import { comparePdf, cycleReadMode } from "../features/view.ts";
import { tts } from "../tts.ts";
import type { Tab } from "./ribbon-types.ts";

export const homeTab: Tab = {
  id: "home",
  labelKey: "tab.home",
  groups: [
    {
      labelKey: "grp.file",
      cmds: [
        { id: "open", labelKey: "cmd.open", icon: "open", run: (a) => a.openFile(), titleKey: "cmd.open.tip" },
        {
          id: "save",
          labelKey: "cmd.save",
          icon: "save",
          needsDoc: true,
          run: (a) => a.save(),
          titleKey: "cmd.save.tip",
        },
        {
          id: "saveAs",
          labelKey: "cmd.saveAs",
          icon: "saveAs",
          needsDoc: true,
          run: (a) => a.save(true),
          titleKey: "cmd.saveAs.tip",
        },
        {
          id: "print",
          labelKey: "cmd.print",
          icon: "print",
          needsDoc: true,
          run: (a) => a.printDoc(),
          titleKey: "cmd.print.tip",
        },
      ],
    },
    {
      labelKey: "grp.create",
      cmds: [
        { id: "merge", labelKey: "cmd.merge", icon: "merge", run: (a) => a.mergeFiles(), titleKey: "cmd.merge.tip" },
        {
          id: "fromImg",
          labelKey: "cmd.fromImg",
          icon: "image",
          run: (a) => a.newFromImages(),
          titleKey: "cmd.fromImg.tip",
        },
        {
          id: "fromHtml",
          labelKey: "cmd.fromHtml",
          icon: "htmlPdf",
          run: fromHtmlOrMarkdown,
          titleKey: "cmd.fromHtml.tip",
        },
      ],
    },
    {
      labelKey: "grp.export",
      cmds: [
        {
          id: "compress",
          labelKey: "cmd.compress",
          icon: "compress",
          needsDoc: true,
          run: compress,
          titleKey: "cmd.compress.tip",
        },
        {
          id: "compare",
          labelKey: "cmd.compare",
          icon: "compare",
          needsDoc: true,
          run: comparePdf,
          titleKey: "cmd.compare.tip",
        },
        { id: "batch", labelKey: "cmd.batch", icon: "batch", run: batchProcess, titleKey: "cmd.batch.tip" },
      ],
    },
    {
      labelKey: "grp.tools",
      cmds: [
        { id: "select", labelKey: "cmd.select", icon: "select", tool: "select", needsDoc: true },
        { id: "hand", labelKey: "cmd.hand", icon: "hand", tool: "hand", needsDoc: true },
      ],
    },
    {
      labelKey: "grp.view",
      cmds: [
        {
          id: "zoomOut",
          labelKey: "cmd.zoomOut",
          icon: "zoomOut",
          needsDoc: true,
          run: (a) => a.setZoom((z) => z / 1.2),
        },
        {
          id: "zoomIn",
          labelKey: "cmd.zoomIn",
          icon: "zoomIn",
          needsDoc: true,
          run: (a) => a.setZoom((z) => z * 1.2),
        },
        { id: "fit", labelKey: "cmd.fit", icon: "fitWidth", needsDoc: true, run: (a) => a.fitWidth() },
        {
          id: "two",
          labelKey: "cmd.two",
          icon: "twoPages",
          needsDoc: true,
          on: (a) => a.layout === "double",
          run: (a) => a.setLayout(a.layout === "double" ? "single" : "double"),
          titleKey: "cmd.two.tip",
        },
        {
          id: "readMode",
          labelKey: "cmd.readMode",
          icon: "readMode",
          needsDoc: true,
          on: (a) => a.readMode !== "normal",
          run: cycleReadMode,
          titleKey: "cmd.readMode.tip",
        },
        {
          id: "tts",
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
        {
          id: "full",
          labelKey: "cmd.full",
          icon: "fullscreen",
          needsDoc: true,
          run: (a) => a.toggleFullScreen(true),
          titleKey: "cmd.full.tip",
        },
      ],
    },
    {
      labelKey: "grp.history",
      cmds: [
        {
          id: "undo",
          labelKey: "cmd.undo",
          icon: "undo",
          needsDoc: true,
          enabled: (a) => !!a.doc?.info.canUndo,
          run: (a) => a.undo(),
          titleKey: "cmd.undo.tip",
        },
        {
          id: "redo",
          labelKey: "cmd.redo",
          icon: "redo",
          needsDoc: true,
          enabled: (a) => !!a.doc?.info.canRedo,
          run: (a) => a.redo(),
          titleKey: "cmd.redo.tip",
        },
      ],
    },
  ],
};
