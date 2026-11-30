// src/components/ListEditor.tsx — محرر قوائم نصية (لصفحة الإعدادات)
import React, { useState } from "react";

export function ListEditor({ title, hint, items, onChange }: {
  title: string; hint?: string; items: string[]; onChange: (items: string[]) => void;
}) {
  const [v, setV] = useState("");
  const add = () => { if (v.trim() && !items.includes(v.trim())) { onChange([...items, v.trim()]); setV(""); } };
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-2 text-sm font-bold">{title} {hint && <span className="text-xs font-normal text-slate-400">— {hint}</span>}</div>
      <div className="mb-2 flex flex-wrap gap-1">
        {items.map((it, i) => (
          <span key={it + i} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">
            {it}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600">✕</button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="إضافة…" className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        <button onClick={add} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
      </div>
    </div>
  );
}
