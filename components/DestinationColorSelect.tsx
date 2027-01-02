"use client";
import { useEffect, useMemo, useRef, useState } from "react";
// @ts-expect-error @types/react-dom is not in devDependencies
import { createPortal } from "react-dom";
import { getDestinationSolidColor } from "@/lib/shop";

interface DestinationColorSelectProps {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  disabled?: boolean;
  size?: "table" | "form";
}

/**
 * قائمة اختيار ملوّنة بالكامل لخانة Déstiner à:
 * يظهر الزر دائماً بلون غامق مميز للاختيار الحالي، وتظهر كل الخيارات داخل القائمة
 * بألوانها الغامقة المختلفة لضمان وضوحها وثباتها في جميع المتصفحات.
 */
export default function DestinationColorSelect({
  value,
  options,
  onChange,
  disabled = false,
  size = "table",
}: DestinationColorSelectProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; openUp: boolean }>({
    top: 0,
    left: 0,
    width: 170,
    openUp: false,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const allOptions = useMemo(() => {
    const cleanVal = String(value ?? "").trim();
    if (cleanVal && !options.includes(cleanVal)) {
      return [cleanVal, ...options];
    }
    return options;
  }, [value, options]);

  const activeColor = getDestinationSolidColor(value);

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      const el = btnRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const menuEstimatedHeight = Math.min(allOptions.length * 32 + 16, 320);
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < menuEstimatedHeight && rect.top > menuEstimatedHeight;
      const width = Math.max(rect.width, 165);
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
      setCoords({
        top: openUp ? rect.top - 4 : rect.bottom + 4,
        left,
        width,
        openUp,
      });
    }

    updatePosition();

    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, allOptions.length]);

  const isTable = size === "table";

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        style={{
          backgroundColor: activeColor,
          borderColor: activeColor,
          color: "#ffffff",
        }}
        className={
          isTable
            ? "flex w-full items-center justify-between gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold text-white shadow-sm outline-none transition hover:brightness-110 disabled:cursor-default disabled:opacity-90"
            : "flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-extrabold text-white shadow-sm outline-none transition hover:brightness-110 disabled:cursor-default disabled:opacity-90"
        }
        title={value || "Déstiner à"}
      >
        <span className="truncate">{value || "—"}</span>
        {!disabled && (
          <svg className="h-3 w-3 shrink-0 opacity-90" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
              clipRule="evenodd"
            />
          </svg>
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUp ? "translateY(-100%)" : undefined,
              zIndex: 9999,
            }}
            className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl ring-1 ring-black/10"
          >
            <div className="flex flex-col gap-1">
              {allOptions.map((opt) => {
                const optColor = getDestinationSolidColor(opt);
                const selected = opt === value;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (opt !== value) onChange(opt);
                    }}
                    style={{
                      backgroundColor: optColor,
                      color: "#ffffff",
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-extrabold text-white transition hover:brightness-110 ${
                      selected ? "ring-2 ring-slate-900 ring-offset-1" : "opacity-95 hover:opacity-100"
                    }`}
                  >
                    <span className="truncate">{opt}</span>
                    {selected && <span className="shrink-0 text-[11px]">✓</span>}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
