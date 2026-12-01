import { useEffect, useState } from "react";
import { formatBytes } from "../../../shared/i18n.ts";
import { type AttachmentInfo, engine } from "../api.ts";
import { Icon } from "../icons.tsx";
import { useApp } from "../state.tsx";

export function AttachmentsPanel() {
  const app = useApp();
  const [items, setItems] = useState<AttachmentInfo[] | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `app.doc?.rev` is a deliberate trigger: the attachment list is reloaded each time the document changes.
  useEffect(() => {
    let dead = false;
    engine
      .attachments()
      .then((list) => !dead && setItems(list))
      .catch(() => !dead && setItems([]));
    return () => {
      dead = true;
    };
  }, [app.doc?.rev]);

  const attachNew = async () => {
    const [f] = await window.papyrus.openDialog({ title: app.t("side.attachOpenTitle"), anyFile: true });
    if (!f) return;
    const ok = await app.mutate(app.t("side.attaching"), () => engine.addAttachment(f.name, f.bytes));
    if (ok) app.notify(app.t("side.attachedMsg", { name: f.name }));
  };

  const extractItem = async (att: AttachmentInfo) => {
    const path = await window.papyrus.saveDialog(att.filename, "any");
    if (!path) return;
    await app.task(app.t("side.extractingAttach"), async () => {
      const bytes = await engine.getAttachmentData(att.key);
      await window.papyrus.writeFile(path, bytes);
      app.notify(app.t("side.attachSaved", { path }));
    });
  };

  const removeItem = async (att: AttachmentInfo) => {
    const ok = await app.ask({
      kind: "confirm",
      title: app.t("side.removeAttachTitle"),
      message: app.t("side.removeAttachMsg", { name: att.filename }),
    });
    if (ok === null) return;
    await app.mutate(app.t("side.removingAttach"), () => engine.deleteAttachment(att.key));
  };

  return (
    <div className="outline-wrap">
      <button type="button" className="outline-add" disabled={!!app.busy} onClick={attachNew}>
        <Icon name="plus" size={14} /> {app.t("side.attachAddBtn")}
      </button>
      {!items ? (
        <p className="empty">{app.t("common.loading")}</p>
      ) : !items.length ? (
        <p className="empty">{app.t("side.attachEmpty")}</p>
      ) : (
        <ul className="comments">
          {items.map((att) => (
            <li key={att.key} className="attach-row">
              <button
                type="button"
                className="citem"
                title={app.t("side.attachSaveTip")}
                onClick={() => extractItem(att)}
              >
                <b className="attach-name">{att.filename}</b>
                <small>{formatBytes(att.size, app.lang)}</small>
              </button>
              <button
                type="button"
                className="cdel"
                title={app.t("side.attachSaveShort")}
                onClick={() => extractItem(att)}
              >
                <Icon name="extract" size={14} />
              </button>
              <button
                type="button"
                className="cdel"
                title={app.t("side.removeAttachTitle")}
                onClick={() => removeItem(att)}
              >
                <Icon name="trash" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
