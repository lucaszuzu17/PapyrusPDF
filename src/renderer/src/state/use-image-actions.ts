import { useCallback } from "react";
import { disposeDoc, engine, engineAt, type OutlineNode } from "../api.ts";
import { prepareImages } from "../images.ts";
import type { InFile } from "../state.tsx";
import { baseName, errText } from "./helpers.ts";
import type { Dialogs } from "./use-dialogs.ts";
import type { DocumentActions } from "./use-document-actions.ts";
import type { DocumentState } from "./use-document-state.ts";
import type { FileActions } from "./use-file-actions.ts";
import type { Language } from "./use-language.ts";
import type { Tabs } from "./use-tabs.ts";
import type { Tasks } from "./use-tasks.ts";

const IMAGE_RE = /\.(png|jpe?g|bmp|gif|webp)$/i;

/** Combining files, making pages from images, and files dropped on the window. */
export function useImageActions(
  state: DocumentState,
  language: Language,
  dialogs: Dialogs,
  tasks: Tasks,
  documentActions: DocumentActions,
  tabActions: Tabs,
  fileActions: FileActions,
) {
  const { page, nextId, docRef, occupied } = state;
  const { tRef, langRef } = language;
  const { askForm } = dialogs;
  const { notify, task } = tasks;
  const { mutate } = documentActions;
  const { loaded } = tabActions;
  const { openData } = fileActions;

  const mergeFiles = useCallback(
    async (given?: InFile[]) => {
      const files =
        given ?? (await window.papyrus.openDialog({ title: tRef.current("state.mergeTitle"), multi: true }));
      if (files.length < 2) {
        if (files.length) notify(tRef.current("state.mergeNeedTwo"));
        return;
      }
      await task(tRef.current("state.merging"), async () => {
        const id = nextId.current++;
        const e = engineAt(id);
        const mergedName = tRef.current("state.mergedName");
        let info = await e.open(files[0].bytes, mergedName);
        if (await e.needsPassword()) {
          disposeDoc(id).catch(() => {});
          throw new Error(tRef.current("state.mergeProtectedErr", { name: files[0].name }));
        }
        const bookmarks: OutlineNode[] = [{ title: baseName(files[0].name), page: 0, children: [] }];
        try {
          for (const f of files.slice(1)) {
            const startPage = info.pageCount;
            try {
              info = await e.insertFromPdf(f.bytes, -1);
            } catch (err) {
              throw new Error(`“${f.name}”: ${errText(err)}`);
            }
            bookmarks.push({ title: baseName(f.name), page: startPage, children: [] });
          }
          if (bookmarks.length > 1) info = await e.setOutline(bookmarks);
        } finally {
          info = await e.info();
          await loaded(id, `${mergedName}.pdf`, null, info);
        }
        notify(tRef.current("state.mergedDone", { files: files.length, pages: info.pageCount }));
      });
    },
    [task, loaded, notify, nextId, tRef],
  );

  const pickImages = useCallback(
    async (given: InFile[] | undefined, title: string) =>
      given ?? (await window.papyrus.openDialog({ title, images: true, multi: true })),
    [],
  );

  const newFromImages = useCallback(
    async (given?: InFile[]) => {
      const files = await pickImages(given, tRef.current("state.imgOpenTitle"));
      if (!files.length) return;
      const v = await askForm({
        title: tRef.current("state.imgFormTitle"),
        okLabel: tRef.current("state.imgFormOk"),
        message: tRef.current("state.imgFormMsg", { n: files.length }),
        fields: [
          {
            id: "page",
            label: tRef.current("state.imgPageSize"),
            type: "select",
            value: "A4",
            options: [
              { value: "A4", label: tRef.current("state.imgOptA4") },
              { value: "Letter", label: tRef.current("state.imgOptLetter") },
              { value: "image", label: tRef.current("state.imgOptOriginal") },
            ],
          },
        ],
      });
      if (!v) return;
      await task(tRef.current("state.creatingPdf"), async () => {
        const imgs = await prepareImages(files, langRef.current);
        const id = nextId.current++;
        const imgTitle = tRef.current("state.imagesName");
        try {
          const info = await engineAt(id).imagesToPdf(imgs, { page: v.page as "A4" | "Letter" | "image" }, imgTitle);
          await loaded(id, `${imgTitle}.pdf`, null, info);
          notify(tRef.current("state.imgCreated", { n: info.pageCount }));
        } catch (err) {
          disposeDoc(id).catch(() => {});
          throw err;
        }
      });
    },
    [askForm, task, loaded, notify, pickImages, langRef, nextId, tRef],
  );

  const insertImages = useCallback(
    async (given?: InFile[]) => {
      const d = docRef.current;
      if (!d) return;
      const files = await pickImages(given, tRef.current("state.insImgTitle"));
      if (!files.length) return;
      const at = given ? -1 : page + 1;
      const ok = await mutate(tRef.current("state.insertingImgs"), async () =>
        engine.insertImages(await prepareImages(files, langRef.current), at, { page: "A4" }),
      );
      if (ok) {
        notify(
          at < 0
            ? tRef.current("state.imgInsertedEnd", { n: files.length })
            : tRef.current("state.imgInsertedAfter", { n: files.length, page: page + 1 }),
        );
      }
    },
    [mutate, notify, page, pickImages, docRef, langRef, tRef],
  );

  const openDropped = useCallback(
    async (dropped: File[]) => {
      if (occupied()) {
        notify(tRef.current("state.busyDrop"));
        return;
      }
      const read = async (f: File): Promise<InFile> => ({
        path: window.papyrus.pathForFile(f) || null,
        name: f.name,
        bytes: new Uint8Array(await f.arrayBuffer()),
      });
      const pdfs = dropped.filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
      const imgs = dropped.filter((f) => IMAGE_RE.test(f.name));
      try {
        if (pdfs.length === 1) await openData(await read(pdfs[0]));
        else if (pdfs.length > 1) await mergeFiles(await Promise.all(pdfs.map(read)));
        else if (imgs.length) {
          const files = await Promise.all(imgs.map(read));
          if (docRef.current) await insertImages(files);
          else await newFromImages(files);
        } else notify(tRef.current("state.dropInvalid"));
      } catch {
        notify(tRef.current("state.dropReadErr"));
      }
    },
    [openData, mergeFiles, insertImages, newFromImages, notify, occupied, docRef, tRef],
  );

  return { mergeFiles, newFromImages, insertImages, openDropped };
}
