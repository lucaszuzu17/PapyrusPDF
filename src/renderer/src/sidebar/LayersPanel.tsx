import { useEffect, useState } from "react";
import { engine, type LayerInfo } from "../api.ts";
import { useApp } from "../state.tsx";

export function LayersPanel() {
  const app = useApp();
  const [items, setItems] = useState<LayerInfo[] | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `app.doc?.id` and `app.doc?.gen` are deliberate triggers: the layer list is reloaded when another document opens or this one is regenerated.
  useEffect(() => {
    let dead = false;
    engine
      .layers()
      .then((list) => !dead && setItems(list))
      .catch(() => !dead && setItems([]));
    return () => {
      dead = true;
    };
  }, [app.doc?.id, app.doc?.gen]);

  const toggle = async (layer: LayerInfo) => {
    const next = await engine.setLayerVisibility(layer.index, !layer.visible).catch(() => null);
    if (next) {
      setItems(next);
      app.rerender();
    }
  };

  if (!items) return <p className="empty">{app.t("common.loading")}</p>;
  if (!items.length) return <p className="empty">{app.t("side.layersEmpty")}</p>;
  return (
    <ul className="comments">
      {items.map((l) => (
        <li key={l.index} className="layer-row">
          <label>
            <input type="checkbox" checked={l.visible} onChange={() => toggle(l)} />
            <span>{l.name}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
