import { useEffect, useState } from "react";
import { engine, type FieldInfo } from "../api.ts";
import { useApp } from "../state.tsx";

export function Field({
  f,
  index,
  style,
  zoom,
}: {
  f: FieldInfo;
  index: number;
  style: Record<string, number | string>;
  zoom: number;
}) {
  const app = useApp();
  const [v, setV] = useState(f.value);
  useEffect(() => setV(f.value), [f.value]);
  const set = (val: string | boolean) => app.mutate(app.t("pv.filling"), () => engine.setField(index, f.id, val));
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const fs = Math.max(9, Math.min(14, (Number(style.height) / zoom) * 0.65)) * zoom;
  if (f.type === "checkbox" || f.type === "radiobutton") {
    const on = f.value !== "Off" && f.value !== "";
    return (
      <input
        type="checkbox"
        className="field check"
        title={f.name}
        style={style}
        checked={on}
        onPointerDown={stop}
        onChange={() => set(!on)}
      />
    );
  }
  if (f.type === "combobox" || f.type === "listbox") {
    return (
      <select
        className="field"
        title={f.name}
        style={{ ...style, fontSize: fs }}
        value={v}
        onPointerDown={stop}
        onChange={(e) => {
          setV(e.target.value);
          set(e.target.value);
        }}
      >
        <option value="" />
        {f.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }
  if (f.type !== "text") return null;
  const props = {
    className: "field",
    title: f.name,
    value: v,
    style: { ...style, fontSize: fs },
    onPointerDown: stop,
    onChange: (e: { target: { value: string } }) => setV(e.target.value),
    onBlur: () => {
      if (v !== f.value) set(v);
    },
  };
  return f.multiline ? <textarea {...props} /> : <input {...props} />;
}
