import { engine } from "../api.ts";
import { generatePassword, passwordStrength } from "../password.ts";
import { type App, base, samePath } from "./shared.ts";

// ---------- protect ----------

export async function protect(a: App): Promise<void> {
  const { t, lang } = a;
  const v = await a.askForm({
    title: t("feat.protectTitle"),
    okLabel: t("feat.protectOk"),
    message: t("feat.protectMsg"),
    fields: [
      {
        id: "pw",
        label: t("feat.protectPw"),
        type: "password",
        value: "",
        span: 3,
        action: {
          label: t("feat.protectGenBtn"),
          reveal: true,
          run: (cur) => {
            const g = generatePassword();
            navigator.clipboard.writeText(g).catch(() => {});
            return { ...cur, pw: g, pw2: g, gen: g };
          },
        },
        note: (cur) => {
          const pw = String(cur.pw);
          if (!pw) return null;
          const st = passwordStrength(pw, lang);
          return { text: `${st.label}. ${st.hint}`, level: st.score };
        },
      },
      {
        id: "pw2",
        label: t("feat.protectPw2"),
        type: "password",
        value: "",
        span: 3,
        note: (cur) =>
          cur.gen && cur.gen === cur.pw && cur.pw === cur.pw2 ? { text: t("feat.protectGenNote") } : null,
      },
      { id: "print", label: t("feat.protectAllowPrint"), type: "checkbox", value: true, span: 3 },
      { id: "copy", label: t("feat.protectAllowCopy"), type: "checkbox", value: true, span: 3 },
      { id: "edit", label: t("feat.protectAllowEdit"), type: "checkbox", value: true, span: 3 },
      { id: "annotate", label: t("feat.protectAllowAnnot"), type: "checkbox", value: true, span: 3 },
      {
        id: "recipient",
        label: t("feat.protectRecipient"),
        type: "text",
        value: "",
        placeholder: t("feat.protectRecipientPh"),
        note: (cur) => (String(cur.recipient).trim() ? { text: t("feat.protectRecipientNote") } : null),
      },
      {
        id: "img",
        label: t("feat.protectImg"),
        type: "select",
        value: "0",
        options: [
          { value: "0", label: t("feat.protectImg0") },
          { value: "150", label: t("feat.protectImg150") },
          { value: "200", label: t("feat.protectImg200") },
        ],
        note: (cur) => (cur.img !== "0" ? { text: t("feat.protectImgNote") } : null),
      },
    ],
    validate: (f) => {
      const pw = String(f.pw);
      if (pw !== String(f.pw2)) return t("feat.protectErrMismatch");
      if (/[,=]/.test(pw)) return t("feat.protectErrChars");
      if (pw.length > 100) return t("feat.protectErrLen");
      const copy = String(f.recipient).trim() || f.img !== "0";
      if (!pw && !copy && f.print && f.copy && f.edit && f.annotate) return t("feat.protectErrEmpty");
      if (String(f.recipient).length > 60) return t("feat.protectErrRecipLen");
      return null;
    },
  });
  if (!v) return;
  const pw = String(v.pw);
  const recipient = String(v.recipient).trim();
  const imageOnly = Number(v.img) || 0;
  const copyOnly = !!recipient || imageOnly > 0;
  const slug = recipient
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);
  const suggested = copyOnly
    ? `${base(a)}_${slug || t("feat.protectImgSuffix")}.pdf`
    : (a.doc!.path ?? `${base(a)}_${t("feat.protectSuffix")}.pdf`);
  const path = await window.papyrus.saveDialog(suggested);
  if (!path) return;
  if (copyOnly && samePath(a.doc!.path, path)) {
    a.notify(t("feat.protectSamePath"));
    return;
  }
  await a.task(copyOnly ? t("feat.protectBusyCopy") : t("feat.protectBusy"), async () => {
    const bytes = await engine.exportProtected({
      userPassword: pw || undefined,
      permissions: { print: !!v.print, copy: !!v.copy, edit: !!v.edit, annotate: !!v.annotate },
      recipient: recipient || undefined,
      imageOnly,
    });
    try {
      await window.papyrus.writeFile(path, bytes);
    } finally {
      await a.refresh();
    }
    if (copyOnly) {
      const what = recipient ? t("feat.protectCopyRecip", { recipient }) : t("feat.protectCopyImg");
      a.notify(t("feat.protectCopyDone", { what, path, pw: pw ? t("feat.protectWithPw") : "" }));
      return;
    }
    await a.adoptFile(path, bytes, pw);
    a.notify(pw ? t("feat.protectDonePw", { path }) : t("feat.protectDonePerm", { path }));
  });
}

export async function unprotect(a: App): Promise<void> {
  const { t } = a;
  const ok = await a.ask({
    kind: "confirm",
    title: t("feat.unprotectTitle"),
    okLabel: t("feat.unprotectOk"),
    message: t("feat.unprotectMsg"),
  });
  if (ok === null) return;
  const path = await window.papyrus.saveDialog(a.doc!.path ?? `${base(a)}_${t("feat.unprotectSuffix")}.pdf`);
  if (!path) return;
  await a.task(t("feat.unprotectBusy"), async () => {
    const bytes = await engine.exportUnprotected();
    try {
      await window.papyrus.writeFile(path, bytes);
    } finally {
      await a.refresh();
    }
    await a.adoptFile(path, bytes);
    a.notify(t("feat.unprotectDone", { path }));
  });
}
