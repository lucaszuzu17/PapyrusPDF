import { chooseStamp } from "../features/decorate.ts";
import type { Tab } from "./ribbon-types.ts";

export const commentTab: Tab = {
  id: "comment",
  labelKey: "tab.comment",
  groups: [
    {
      labelKey: "grp.markup",
      cmds: [
        { id: "hl", labelKey: "cmd.hl", icon: "highlight", tool: "highlight", needsDoc: true },
        { id: "ul", labelKey: "cmd.ul", icon: "underline", tool: "underline", needsDoc: true },
        { id: "so", labelKey: "cmd.so", icon: "strike", tool: "strikeout", needsDoc: true },
      ],
    },
    {
      labelKey: "grp.notes",
      cmds: [
        { id: "note", labelKey: "cmd.note", icon: "note", tool: "note", needsDoc: true },
        { id: "ft", labelKey: "cmd.ft", icon: "freetext", tool: "freetext", needsDoc: true },
      ],
    },
    {
      labelKey: "grp.draw",
      cmds: [
        { id: "ink", labelKey: "cmd.ink", icon: "ink", tool: "ink", needsDoc: true },
        { id: "rect", labelKey: "cmd.rect", icon: "rect", tool: "rect", needsDoc: true },
        { id: "ell", labelKey: "cmd.ell", icon: "ellipse", tool: "ellipse", needsDoc: true },
        { id: "line", labelKey: "cmd.line", icon: "line", tool: "line", needsDoc: true },
        { id: "arrow", labelKey: "cmd.arrow", icon: "arrow", tool: "arrow", needsDoc: true },
      ],
    },
    {
      labelKey: "grp.stampMeasure",
      cmds: [
        {
          id: "stamp",
          labelKey: "cmd.stamp",
          icon: "stamp",
          needsDoc: true,
          run: chooseStamp,
          titleKey: "cmd.stamp.tip",
        },
        {
          id: "measure",
          labelKey: "cmd.measure",
          icon: "ruler",
          tool: "measure",
          needsDoc: true,
          titleKey: "cmd.measure.tip",
        },
      ],
    },
    { labelKey: "grp.color", cmds: ["color"] },
  ],
};
