import { chooseOverlayImage, headerFooter, numberPages, removeWatermarks, watermark } from "../features/decorate.ts";
import { batesNumbering } from "../features/pages.ts";
import type { Tab } from "./ribbon-types.ts";

export const editTab: Tab = {
  id: "edit",
  labelKey: "tab.edit",
  groups: [
    {
      labelKey: "grp.content",
      cmds: [
        { id: "et", labelKey: "cmd.et", icon: "editText", tool: "edittext", needsDoc: true, titleKey: "cmd.et.tip" },
        { id: "at", labelKey: "cmd.at", icon: "addText", tool: "addtext", needsDoc: true, titleKey: "cmd.at.tip" },
        {
          id: "oimg",
          labelKey: "cmd.oimg",
          icon: "overlayImg",
          needsDoc: true,
          run: chooseOverlayImage,
          titleKey: "cmd.oimg.tip",
        },
        { id: "lnk", labelKey: "cmd.lnk", icon: "link", tool: "link", needsDoc: true, titleKey: "cmd.lnk.tip" },
        {
          id: "repl",
          labelKey: "cmd.repl",
          icon: "replace",
          needsDoc: true,
          run: (a) => a.setPanel("search"),
          titleKey: "cmd.repl.tip",
        },
      ],
    },
    {
      labelKey: "grp.allPages",
      cmds: [
        {
          id: "hf",
          labelKey: "cmd.hf",
          icon: "header",
          needsDoc: true,
          run: headerFooter,
          titleKey: "cmd.hf.tip",
        },
        { id: "num", labelKey: "cmd.num", icon: "number", needsDoc: true, run: numberPages },
        {
          id: "bates",
          labelKey: "cmd.bates",
          icon: "bates",
          needsDoc: true,
          run: batesNumbering,
          titleKey: "cmd.bates.tip",
        },
        {
          id: "wm",
          labelKey: "cmd.wm",
          icon: "watermark",
          needsDoc: true,
          run: watermark,
          titleKey: "cmd.wm.tip",
        },
        {
          id: "wmOff",
          labelKey: "cmd.wmOff",
          icon: "watermarkOff",
          needsDoc: true,
          run: removeWatermarks,
          titleKey: "cmd.wmOff.tip",
        },
      ],
    },
    {
      labelKey: "grp.history",
      cmds: [
        {
          id: "undo2",
          labelKey: "cmd.undo",
          icon: "undo",
          needsDoc: true,
          enabled: (a) => !!a.doc?.info.canUndo,
          run: (a) => a.undo(),
        },
        {
          id: "redo2",
          labelKey: "cmd.redo",
          icon: "redo",
          needsDoc: true,
          enabled: (a) => !!a.doc?.info.canRedo,
          run: (a) => a.redo(),
        },
      ],
    },
  ],
};
