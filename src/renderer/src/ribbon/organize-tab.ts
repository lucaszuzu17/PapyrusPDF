import { engine } from "../api.ts";
import { cropPages, normalizeSizes, pageLabels } from "../features/pages.ts";
import { type Tab, targets } from "./ribbon-types.ts";

export const organizeTab: Tab = {
  id: "organize",
  labelKey: "tab.organize",
  groups: [
    {
      labelKey: "grp.display",
      cmds: [
        {
          id: "grid",
          labelKey: "cmd.grid",
          icon: "grid",
          needsDoc: true,
          run: (a) => a.setView(a.view === "organize" ? "read" : "organize"),
        },
      ],
    },
    {
      labelKey: "grp.pages",
      cmds: [
        {
          id: "rl",
          labelKey: "cmd.rl",
          icon: "rotateCcw",
          needsDoc: true,
          run: (a) => a.mutate(a.t("ribbon.rotating"), () => engine.rotatePages(targets(a), -90)),
        },
        {
          id: "rr",
          labelKey: "cmd.rr",
          icon: "rotateCw",
          needsDoc: true,
          run: (a) => a.mutate(a.t("ribbon.rotating"), () => engine.rotatePages(targets(a), 90)),
        },
        {
          id: "del",
          labelKey: "cmd.del",
          icon: "trash",
          needsDoc: true,
          run: async (a) => {
            const tgt = targets(a);
            const ok = await a.ask({
              kind: "confirm",
              title: a.t("ribbon.delPagesTitle"),
              message:
                tgt.length === 1
                  ? a.t("ribbon.delPageOne", { n: tgt[0] + 1 })
                  : a.t("ribbon.delPageMany", { n: tgt.length }),
            });
            if (ok !== null) {
              await a.mutate(a.t("common.deleting"), () => engine.deletePages(tgt));
              a.setSelectedPages([]);
            }
          },
        },
        {
          id: "blank",
          labelKey: "cmd.blank",
          icon: "blank",
          needsDoc: true,
          run: (a) => a.mutate(a.t("common.inserting"), () => engine.insertBlankPage(Math.max(...targets(a)) + 1)),
        },
        {
          id: "crop",
          labelKey: "cmd.crop",
          icon: "crop",
          needsDoc: true,
          run: cropPages,
          titleKey: "cmd.crop.tip",
        },
        {
          id: "norm",
          labelKey: "cmd.norm",
          icon: "pageSize",
          needsDoc: true,
          run: normalizeSizes,
          titleKey: "cmd.norm.tip",
        },
        {
          id: "plbl",
          labelKey: "cmd.plbl",
          icon: "pageLabel",
          needsDoc: true,
          run: pageLabels,
          titleKey: "cmd.plbl.tip",
        },
      ],
    },
    {
      labelKey: "grp.files",
      cmds: [
        {
          id: "insf",
          labelKey: "cmd.insf",
          icon: "insertFile",
          needsDoc: true,
          run: async (a) => {
            const [f] = await window.papyrus.openDialog({ title: a.t("ribbon.insertPdfTitle") });
            if (f)
              await a.mutate(a.t("common.inserting"), () => engine.insertFromPdf(f.bytes, Math.max(...targets(a)) + 1));
          },
        },
        {
          id: "insImg",
          labelKey: "cmd.insImg",
          icon: "image",
          needsDoc: true,
          run: (a) => a.insertImages(),
          titleKey: "cmd.insImg.tip",
        },
        {
          id: "ext",
          labelKey: "cmd.ext",
          icon: "extract",
          needsDoc: true,
          run: async (a) => {
            const tgt = [...targets(a)].sort((x, y) => x - y);
            const path = await window.papyrus.saveDialog(
              `${a.doc!.name.replace(/\.pdf$/i, "")}_${a.t("ribbon.pagesSuffix")}_${tgt.map((p) => p + 1).join("-")}.pdf`,
            );
            if (!path) return;
            await a.task(a.t("ribbon.extracting"), async () => {
              await window.papyrus.writeFile(path, await engine.extractPages(tgt));
              a.notify(a.t("ribbon.extractedMsg", { n: tgt.length, path }));
            });
          },
        },
        {
          id: "split",
          labelKey: "cmd.split",
          icon: "split",
          needsDoc: true,
          run: async (a) => {
            const v = await a.ask({
              kind: "prompt",
              title: a.t("ribbon.splitTitle"),
              message: a.t("ribbon.splitMsg"),
              value: "1",
            });
            const every = Number(v);
            if (!v || !Number.isInteger(every) || every < 1) return;
            const dir = await window.papyrus.folderDialog();
            if (!dir) return;
            await a.task(a.t("ribbon.splitting"), async () => {
              const parts = await engine.split(every);
              const base = a.doc!.name.replace(/\.pdf$/i, "");
              const suffix = a.t("ribbon.splitSuffix");
              for (let i = 0; i < parts.length; i++)
                await window.papyrus.writeFile(
                  await window.papyrus.joinPath(dir, `${base}_${suffix}${i + 1}.pdf`),
                  parts[i],
                );
              a.notify(a.t("ribbon.splitDone", { n: parts.length, dir }));
            });
          },
        },
      ],
    },
  ],
};
