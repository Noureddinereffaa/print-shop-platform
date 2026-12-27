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
  placeholder, allowFree = true, emptyHint, required = false, error = false,
}: {
  label: string;
  fetchOptions: (q: string) => Promise<SmartOption[]>;
  value: string;
  onValueChange: (v: string) => void;
  onSelect?: (opt: SmartOption) => void;
  placeholder?: string;
  allowFree?: boolean;
  emptyHint?: string;
  required?: boolean;
  error?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<SmartOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveIdx(-1);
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

  const choose = (o: SmartOption) => {
    onValueChange(o.title);
    onSelect?.(o);
    setOpen(false);
    setActiveIdx(-1);
  };

  return (
    <div ref={box} className="relative">
      <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-600">
        <span>{label}</span>
        {required && <span className="text-rose-500">*</span>}
      </label>
      <div className="relative">
        <input
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => { onValueChange(e.target.value); setOpen(true); }}
          onKeyDown={(e) => {
            if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              setOpen(true);
              return;
            }
            if (!open || opts.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIdx((i) => (i + 1) % opts.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIdx((i) => (i <= 0 ? opts.length - 1 : i - 1));
            } else if (e.key === "Enter" && activeIdx >= 0 && opts[activeIdx]) {
              e.preventDefault();
              choose(opts[activeIdx]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className={
            "w-full rounded-xl border bg-white py-2 pr-3 pl-7 text-sm font-medium text-slate-900 outline-none transition " +
            (error
              ? "border-rose-400 ring-2 ring-rose-100"
              : "border-slate-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-100")
          }
          inputMode="search"
        />
        {value.trim().length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => { onValueChange(""); setOpen(true); }}
            className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full px-1 text-xs font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title="مسح"
          >
            ✕
          </button>
        )}
      </div>
      {open && (value.trim().length > 0 || opts.length > 0) && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
          {loading && <div className="px-3 py-2.5 text-xs font-semibold text-slate-400">جارٍ البحث…</div>}
          {!loading && opts.length === 0 && (
            <div className="px-3 py-2.5 text-xs text-slate-500">
              {allowFree ? (emptyHint ?? "لا نتائج — سيُنشأ جديد تلقائياً عند الحفظ") : "لا نتائج"}
            </div>
          )}
          {opts.map((o, idx) => (
            <button
              key={o.id}
              type="button"
              onClick={() => choose(o)}
              className={
                "block w-full border-b border-slate-100 px-3 py-2 text-right transition last:border-0 " +
                (idx === activeIdx ? "bg-rose-50 text-rose-900" : "hover:bg-slate-50")
              }
            >
              <div className="text-xs font-bold text-slate-800">{o.title}</div>
              {o.subtitle && <div className="text-[11px] text-slate-500">{o.subtitle}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
