import {
  engine,
  type FieldInfo,
  type LinkInfo,
  type NewFieldKind,
  type PageInfo,
  type Point,
  type Rect,
} from "../api.ts";
import { dataUrlBytes } from "../images.ts";
import type { App } from "./page-types.ts";

/** The tools that put something on the page: form fields, links, images, signatures and stamps. */
export function placingTools(app: App, index: number, info: PageInfo, fields: FieldInfo[]) {
  const createFieldAt = async (rect: Rect) => {
    const v = await app.askForm({
      title: app.t("pv.createFieldTitle"),
      okLabel: app.t("pv.createFieldOk"),
      fields: [
        {
          id: "kind",
          label: app.t("pv.fieldKind"),
          type: "select",
          value: "text",
          span: 3,
          options: [
            { value: "text", label: app.t("pv.fieldText") },
            { value: "multiline", label: app.t("pv.fieldMultiline") },
            { value: "checkbox", label: app.t("pv.fieldCheckbox") },
            { value: "combobox", label: app.t("pv.fieldCombobox") },
            { value: "signature", label: app.t("pv.fieldSignature") },
          ],
        },
        {
          id: "name",
          label: app.t("pv.fieldName"),
          type: "text",
          value: `${app.t("pv.fieldDefaultPrefix")}${fields.length + 1}`,
          span: 3,
        },
        {
          id: "options",
          label: app.t("pv.fieldOptions"),
          type: "text",
          value: app.t("pv.fieldOptionsDefault"),
          span: 6,
          showIf: (f) => f.kind === "combobox",
        },
      ],
      validate: (f) => (String(f.name).trim() ? null : app.t("pv.fieldNameRequired")),
    });
    if (!v) return;
    const isMulti = v.kind === "multiline";
    const kind: NewFieldKind = isMulti ? "text" : (v.kind as NewFieldKind);
    const options =
      kind === "combobox"
        ? String(v.options)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    const ok = await app.mutate(app.t("pv.creatingField"), () =>
      engine.createField({
        page: index,
        kind,
        name: String(v.name).trim(),
        rect,
        multiline: isMulti,
        options,
      }),
    );
    if (ok) app.notify(app.t("pv.fieldCreated", { name: String(v.name).trim() }));
  };

  const createLinkAt = async (rect: Rect) => {
    const total = app.doc?.info.pageCount ?? 1;
    const v = await app.askForm({
      title: app.t("pv.createLinkTitle"),
      okLabel: app.t("pv.createLinkOk"),
      fields: [
        {
          id: "kind",
          label: app.t("pv.linkDest"),
          type: "select",
          value: "page",
          options: [
            { value: "page", label: app.t("pv.linkPage") },
            { value: "url", label: app.t("pv.linkUrl") },
          ],
        },
        {
          id: "page",
          label: app.t("pv.linkPageNum", { total }),
          type: "number",
          value: String(Math.min(total, index + 2)),
          showIf: (f) => f.kind === "page",
        },
        {
          id: "uri",
          label: app.t("pv.linkUri"),
          type: "text",
          value: "https://",
          showIf: (f) => f.kind === "url",
          placeholder: app.t("pv.linkUriPh"),
        },
      ],
      validate: (f) => {
        if (f.kind === "page") {
          const n = Number(String(f.page).trim());
          return Number.isInteger(n) && n >= 1 && n <= total ? null : app.t("pv.linkPageInvalid", { total });
        }
        return /^(https?:\/\/|mailto:)/i.test(String(f.uri).trim()) ? null : app.t("pv.linkUriInvalid");
      },
    });
    if (!v) return;
    const target = v.kind === "page" ? { page: Number(String(v.page).trim()) - 1 } : { uri: String(v.uri).trim() };
    const ok = await app.mutate(app.t("pv.insertingLink"), () => engine.addLink(index, rect, target));
    if (ok) app.notify(app.t("pv.linkCreated"));
  };

  const openLink = async (l: LinkInfo) => {
    if (!l.isExternal && l.targetPage >= 0) {
      app.goTo(l.targetPage);
      return;
    }
    if (l.isExternal) {
      const ok = await app.ask({
        kind: "confirm",
        title: app.t("pv.openExtTitle"),
        okLabel: app.t("pv.openExtOk"),
        message: app.t("pv.openExtMsg", { uri: l.uri }),
      });
      if (ok !== null) await window.papyrus.openExternal(l.uri);
    }
  };

  const placeOverlayImage = async (r: Rect, big: boolean, p: Point) => {
    const img = app.overlayImg;
    if (!img) {
      app.notify(app.t("pv.needOverlayImg"));
      return;
    }
    let rect = r;
    if (!big) {
      const w = Math.min(200, info.width - 24);
      const h = (w * img.height) / Math.max(1, img.width);
      const x = Math.min(Math.max(p[0] - w / 2, info.x + 4), info.x + info.width - w - 4);
      const y = Math.min(Math.max(p[1] - h / 2, info.y + 4), info.y + info.height - h - 4);
      rect = [x, y, x + w, y + h];
    }
    await app.mutate(app.t("pv.insertingImg"), () => engine.addImageToPage(index, rect, img.bytes));
  };

  const placeSignature = async (p: Point) => {
    let sig = app.signature;
    if (!sig) {
      sig = await app.ask({ kind: "signature", title: app.t("ribbon.newSigTitle") });
      if (!sig) return;
      app.setSignature(sig);
    }
    const img = new Image();
    img.src = sig;
    await img.decode();
    const w = 160,
      h = (w * img.naturalHeight) / img.naturalWidth;
    const png = Uint8Array.from(atob(sig.split(",")[1]), (c) => c.charCodeAt(0));
    await app.mutate(app.t("pv.signing"), () =>
      engine.addAnnotation(index, {
        kind: "Stamp",
        rect: [p[0] - w / 2, p[1] - h / 2, p[0] + w / 2, p[1] + h / 2],
        png,
      }),
    );
  };

  const placeStamp = async (p: Point) => {
    const st = app.stamp;
    if (!st) {
      app.notify(app.t("pv.needStamp"));
      return;
    }
    // keeps the whole stamp inside the page
    const w = Math.min(st.width, info.width - 8),
      h = (w * st.height) / st.width;
    const x = Math.min(Math.max(p[0] - w / 2, info.x + 4), info.x + info.width - w - 4);
    const y = Math.min(Math.max(p[1] - h / 2, info.y + 4), info.y + info.height - h - 4);
    await app.mutate(app.t("pv.stamping"), () =>
      engine.addAnnotation(index, { kind: "Stamp", rect: [x, y, x + w, y + h], png: dataUrlBytes(st.png) }),
    );
  };

  return { createFieldAt, createLinkAt, openLink, placeOverlayImage, placeSignature, placeStamp };
}

export type PlacingTools = ReturnType<typeof placingTools>;
