import { engine, type OutlineNode } from "../api.ts";
import { Icon } from "../icons.tsx";
import { useApp } from "../state.tsx";

export function OutlinePanel() {
  const app = useApp();
  const nodes = app.doc!.info.outline;

  const saveOutline = (next: OutlineNode[]) => app.mutate(app.t("side.outlineSaving"), () => engine.setOutline(next));

  const addHere = async () => {
    const title = await app.ask({
      kind: "prompt",
      title: app.t("side.outlineNewTitle"),
      message: app.t("side.outlineNewMsg", { n: app.page + 1 }),
      value: app.t("side.outlineNewDefault", { n: app.page + 1 }),
    });
    if (!title?.trim()) return;
    await saveOutline([...nodes, { title: title.trim(), page: app.page, children: [] }]);
  };

  const generateAuto = async () => {
    if (nodes.length) {
      const ok = await app.ask({
        kind: "confirm",
        title: app.t("side.outlineAutoTitle"),
        okLabel: app.t("side.outlineAutoOk"),
        message: app.t("side.outlineAutoMsg"),
      });
      if (ok === null) return;
    }
    const r = await app.task(app.t("side.outlineDetecting"), () => engine.autoOutline());
    if (!r) return;
    if (!r.count) {
      app.notify(app.t("side.outlineNoneFound"));
      return;
    }
    await app.mutate("…", async () => r.info);
    app.notify(app.t("side.outlineAutoDone", { n: r.count }));
  };

  const updateAt = (list: OutlineNode[], path: number[], fn: (n: OutlineNode) => OutlineNode | null): OutlineNode[] => {
    const [head, ...rest] = path;
    const out: OutlineNode[] = [];
    list.forEach((item, idx) => {
      if (idx !== head) {
        out.push(item);
        return;
      }
      if (rest.length === 0) {
        const res = fn(item);
        if (res) out.push(res);
      } else {
        out.push({ ...item, children: updateAt(item.children, rest, fn) });
      }
    });
    return out;
  };

  const renameAt = async (path: number[], curTitle: string) => {
    const title = await app.ask({
      kind: "prompt",
      title: app.t("side.outlineRenameTitle"),
      message: app.t("side.outlineRenameMsg"),
      value: curTitle,
    });
    if (title === null || !title.trim()) return;
    await saveOutline(updateAt(nodes, path, (n) => ({ ...n, title: title.trim() })));
  };

  const removeAt = async (path: number[]) => {
    await saveOutline(updateAt(nodes, path, () => null));
  };

  // biome-ignore lint/correctness/noComponentHookFactories: the tree reads this panel's closures (renameAt, removeAt); moving it out would change when React remounts it, so it stays here in this formatting-only pass.
  const Tree = ({ items, prefix }: { items: OutlineNode[]; prefix: number[] }) => (
    <ul className="tree">
      {items.map((n, i) => {
        const path = [...prefix, i];
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: outline entries have no id; their position in the tree is the path every action uses.
          <li key={i}>
            <div className="tree-row">
              <button type="button" className="tree-go" disabled={n.page < 0} onClick={() => app.goTo(n.page)}>
                <span>{n.title || app.t("side.outlineUntitled")}</span>
                {n.page >= 0 && (
                  <small>
                    {app.t("common.pageShort")} {n.page + 1}
                  </small>
                )}
              </button>
              <button
                type="button"
                className="tree-act"
                title={app.t("side.outlineRenameTip")}
                onClick={() => renameAt(path, n.title)}
              >
                ✎
              </button>
              <button
                type="button"
                className="tree-act"
                title={app.t("side.outlineRemoveTip")}
                onClick={() => removeAt(path)}
              >
                <Icon name="trash" size={13} />
              </button>
            </div>
            {n.children.length > 0 && <Tree items={n.children} prefix={path} />}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="outline-wrap">
      <div className="side-tools">
        <button type="button" className="outline-add" disabled={!!app.busy} onClick={addHere}>
          <Icon name="plus" size={14} /> {app.t("side.outlineAddHere", { n: app.page + 1 })}
        </button>
        <button
          type="button"
          className="outline-add"
          disabled={!!app.busy}
          title={app.t("side.outlineAutoTip")}
          onClick={generateAuto}
        >
          <Icon name="sparkle" size={14} /> {app.t("side.outlineAutoBtn")}
        </button>
      </div>
      {nodes.length ? <Tree items={nodes} prefix={[]} /> : <p className="empty">{app.t("side.outlineEmpty")}</p>}
    </div>
  );
}
