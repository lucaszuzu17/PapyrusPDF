import { exportImages, fromHtmlOrMarkdown, toCsv, toText, toWord } from "../features/convert.ts";
import type { Tab } from "./ribbon-types.ts";

export const convertTab: Tab = {
  id: "convert",
  labelKey: "tab.convert",
  groups: [
    {
      labelKey: "grp.fromPdf",
      cmds: [
        {
          id: "toWord",
          labelKey: "cmd.toWord",
          icon: "toWord",
          needsDoc: true,
          run: toWord,
          titleKey: "cmd.toWord.tip",
        },
        {
          id: "toCsv",
          labelKey: "cmd.toCsv",
          icon: "csv",
          needsDoc: true,
          run: toCsv,
          titleKey: "cmd.toCsv.tip",
        },
        {
          id: "toText",
          labelKey: "cmd.toText",
          icon: "toText",
          needsDoc: true,
          run: toText,
          titleKey: "cmd.toText.tip",
        },
        {
          id: "toImg2",
          labelKey: "cmd.toImg",
          icon: "imageOut",
          needsDoc: true,
          run: exportImages,
          titleKey: "cmd.toImg.tip",
        },
      ],
    },
    {
      labelKey: "grp.toPdf",
      cmds: [
        {
          id: "fromImg2",
          labelKey: "cmd.fromImg",
          icon: "image",
          run: (a) => a.newFromImages(),
          titleKey: "cmd.fromImg.tip",
        },
        {
          id: "fromHtml2",
          labelKey: "cmd.fromHtml",
          icon: "htmlPdf",
          run: fromHtmlOrMarkdown,
          titleKey: "cmd.fromHtml.tip",
        },
        { id: "merge2", labelKey: "cmd.merge", icon: "merge", run: (a) => a.mergeFiles(), titleKey: "cmd.merge.tip" },
      ],
    },
  ],
};
