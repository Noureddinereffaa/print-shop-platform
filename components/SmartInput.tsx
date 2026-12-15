"use client";
// components/SmartInput.tsx — إدخال ذكي باقتراحات فورية (أصناف، عملاء...) من قاعدة البيانات
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

export type SmartOption = {
  id: string;
  title: string;
  subtitle?: string;
  raw: any;
};

export default function SmartInput({
  label, fetchOptions, value, onValueChange, onSelect,
  placeholder, allowFree = true, emptyHint,
}: {
  label: string;
  fetchOptions: (q: string) => Promise<SmartOption[]>;
  value: string;
  onValueChange: (v: string) => void;
  onSelect?: (opt: SmartOption) => void;
  placeholder?: string;
  allowFree?: boolean;
  emptyHint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<SmartOption[]>([]);
  const [loading, setLoading] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!open) return;
      setLoading(true);
      try { setOpts(await fetchOptions(value)); } finally { setLoading(false); }
    }, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, open]);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  return (
    <div ref={box} className="relative">
      <label className="mb-1 block text-xs font-semibold text-slate-500">{label}</label>
      <input
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => { onValueChange(e.target.value); setOpen(true); }}
        placeholder={placeholder}
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
        inputMode="search"
      />
      {open && (value.trim().length > 0 || opts.length > 0) && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {loading && <div className="px-3 py-2 text-sm text-slate-400">جارٍ البحث…</div>}
          {!loading && opts.length === 0 && (
            <div className="px-3 py-2 text-sm text-slate-400">
              {allowFree ? (emptyHint ?? "لا نتائج — سيُنشأ جديد عند الحفظ") : "لا نتائج"}
            </div>
          )}
          {opts.map((o) => (
            <button key={o.id} type="button"
              onClick={() => { onValueChange(o.title); onSelect?.(o); setOpen(false); }}
              className="block w-full border-b border-slate-100 px-3 py-2 text-right last:border-0 hover:bg-rose-50">
              <div className="text-sm font-semibold text-slate-800">{o.title}</div>
              {o.subtitle && <div className="text-xs text-slate-500">{o.subtitle}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
