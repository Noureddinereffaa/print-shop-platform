// src/components/AutoComplete.tsx — الإدخال الذكي (Fuzzy بالعربية والفرنسية)
import React, { useMemo, useState } from "react";
import { fuzzy, type FuzzyEntry } from "../lib/utils";

export function AutoComplete({ items, value, onChange, placeholder, allowNew }: {
  items: FuzzyEntry[];
  value: string; onChange: (v: string, exact?: boolean) => void; placeholder: string; allowNew?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const res = useMemo(() => fuzzy(items, q), [q, items]);
  return (
    <div className="relative flex-1 min-w-[150px]">
      <input
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
        value={open ? q : value}
        placeholder={placeholder}
        onFocus={() => { setOpen(true); setQ(""); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && allowNew && q.trim()) { onChange(q.trim()); setOpen(false); } }}
      />
      {open && res.length > 0 && (
        <div className="absolute z-30 mt-1 w-full max-h-60 overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {res.map((r, i) => (
            <button key={i} type="button" className="block w-full px-3 py-2 text-right text-sm hover:bg-rose-50"
              onMouseDown={() => { onChange(r.label, true); setOpen(false); }}>
              <div className="font-medium text-slate-800">{r.label}</div>
              {r.sub && <div className="text-xs text-slate-500">{r.sub}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
