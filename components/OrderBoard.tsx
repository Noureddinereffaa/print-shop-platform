"use client";
// components/OrderBoard.tsx — لوحة الطلبات الحية + إسناد المهام + مرفقات الصور (الوضع المفتوح)
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

const ETAT_FLOW: Record<string, string> = {
  en_attente: "en_cours", en_cours: "finie", finie: "finie", annule: "annule",
};
const ETAT_STYLE: Record<string, string> = {
  en_attente: "bg-slate-100 text-slate-600",
  en_cours: "bg-amber-100 text-amber-800",
  finie: "bg-emerald-100 text-emerald-700",
  annule: "bg-rose-50 text-rose-400 line-through",
};
const ETAT_LABEL: Record<string, string> = {
  en_attente: "في الانتظار", en_cours: "قيد العمل", finie: "منتهي ✓", annule: "ملغى",
};
const TYPE_LABEL: Record<string, string> = { design: "تصميم", print: "طباعة", photo: "تصوير" };

export default function OrderBoard({ origin }: { origin: "impression" | "serigraphie" }) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [orders, setOrders] = useState<any[]>([]);
  const [workers, setWorkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [assignFor, setAssignFor] = useState<any | null>(null);
  const [taskType, setTaskType] = useState<"design" | "print" | "photo">("design");
  const [assignee, setAssignee] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoLineId = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr("");
    let q = supabase
      .from("orders")
      .select("id, order_no, date, priority, customers(name), channels(name, color), order_lines(*, assets(id, kind, file_url))")
      .eq("date", date).eq("archived", false).order("order_no");
    const { data, error } = await q;
    if (error) setErr(error.message);
    let list = data ?? [];
    if (origin === "serigraphie")
      list = list
        .map((o: any) => ({ ...o, order_lines: (o.order_lines ?? []).filter((l: any) => l.technique === "Sérigraphie" || l.origin === "serigraphie") }))
        .filter((o: any) => o.order_lines.length > 0);
    setOrders(list);
    setLoading(false);
  }, [date, origin]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("users").select("id, name, role").eq("active", true);
      setWorkers((data ?? []).filter((u: any) => ["infographe", "serigraphe", "photographer"].includes(u.role)));
    })();
  }, []);
  useEffect(() => {
    const ch = supabase.channel("orders-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "order_lines" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const cycleEtat = async (line: any) => {
    const next = ETAT_FLOW[line.etat];
    if (!next || next === line.etat) return;
    await supabase.from("order_lines").update({ etat: next }).eq("id", line.id);
  };
  const cancelLine = async (line: any) => {
    await supabase.from("order_lines").update({ etat: line.etat === "annule" ? "en_attente" : "annule" }).eq("id", line.id);
  };

  const assign = async () => {
    if (!assignFor || !assignee) return;
    setBusy(true);
    const w = workers.find((x) => x.id === assignee);
    const patch: any = { order_line_id: assignFor.id, assignee_id: assignee, type: taskType, status: "open" };
    if (taskType === "photo") await supabase.from("order_lines").update({ photographer_id: assignee }).eq("id", assignFor.id);
    else if (w?.role === "infographe") await supabase.from("order_lines").update({ design_state: "wip" }).eq("id", assignFor.id);
    await supabase.from("tasks").insert(patch);
    setBusy(false); setAssignFor(null); setAssignee("");
  };

  const pickPhoto = (lineId: string) => {
    photoLineId.current = lineId;
    fileRef.current?.click();
  };
  const uploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const lineId = photoLineId.current;
    if (!file || !lineId) return;
    setBusy(true); setErr("");
    const path = `${lineId}/${Date.now()}-${file.name.replace(/\s+/g, "_")}`;
    const { error: upErr } = await supabase.storage.from("assets").upload(path, file, { upsert: true });
    if (upErr) { setErr("رفع الصورة: " + upErr.message); setBusy(false); return; }
    const { data: url } = supabase.storage.from("assets").getPublicUrl(path);
    await supabase.from("assets").insert({ order_line_id: lineId, kind: "photo", file_url: url.publicUrl });
    setBusy(false);
    e.target.value = "";
    load();
  };

  const shiftDate = (d: number) => {
    const dt = new Date(date + "T12:00:00");
    dt.setDate(dt.getDate() + d);
    setDate(dt.toISOString().slice(0, 10));
  };

  return (
    <main className="mx-auto max-w-3xl px-3 pb-24 py-4 sm:px-6">
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={uploadPhoto} />
      <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-2">
        <button onClick={() => shiftDate(-1)} className="rounded-xl px-4 py-2 text-lg text-slate-500 hover:bg-slate-100">›</button>
        <div className="text-center">
          <div className="text-sm font-bold">{date === new Date().toISOString().slice(0, 10) ? "اليوم" : date}</div>
          <div className="text-xs text-slate-400">{orders.length} طلب</div>
        </div>
        <button onClick={() => shiftDate(1)} className="rounded-xl px-4 py-2 text-lg text-slate-500 hover:bg-slate-100">‹</button>
      </div>

      {err && <div className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</div>}
      {loading && <div className="py-10 text-center text-slate-400">جارٍ التحميل…</div>}
      {!loading && orders.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">لا طلبات في هذا اليوم</div>
      )}

      {orders.map((o: any) => (
        <section key={o.id} className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between px-3 py-2" style={{ background: (o.channels?.color ?? "#94a3b8") + "22" }}>
            <div>
              <span className="text-sm font-bold">{o.order_no}</span>
              <span className="mx-2 text-sm text-slate-600">{o.customers?.name}</span>
              {o.priority === "urgent" && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">Urgent</span>}
            </div>
            <span className="text-xs" style={{ color: o.channels?.color }}>{o.channels?.name}</span>
          </div>
          {o.order_lines.map((l: any) => {
            const photos = (l.assets ?? []).filter((a: any) => a.kind === "photo");
            return (
              <div key={l.id} className="border-t border-slate-100 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className={"truncate text-sm font-semibold " + (l.etat === "finie" ? "text-slate-400 line-through" : "text-slate-800")}>
                      {l.article_text}
                    </div>
                    <div className="text-xs text-slate-400">
                      × {l.quantite} • {l.technique}
                      {l.attributes?.envoyer_pour ? ` • → ${l.attributes.envoyer_pour}` : ""}
                      {l.remarque ? ` • 📝 ${l.remarque}` : ""}
                    </div>
                  </div>
                  <button onClick={() => { setAssignFor(l); setTaskType(l.technique === "Sérigraphie" ? "print" : "design"); }}
                    className="shrink-0 text-xs text-rose-500 hover:text-rose-700" title="إسناد مهمة">← سند</button>
                  <button onClick={() => cycleEtat(l)}
                    className={"shrink-0 rounded-full px-3 py-1.5 text-xs font-bold " + ETAT_STYLE[l.etat]}>
                    {l.etat === "annule" ? "استعادة" : ETAT_LABEL[l.etat] + " →"}
                  </button>
                  <button onClick={() => cancelLine(l)} className="shrink-0 text-xs text-slate-300 hover:text-rose-500">✕</button>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <button onClick={() => pickPhoto(l.id)} className="text-[11px] text-slate-400 hover:text-rose-600">
                    📷 {photos.length > 0 ? `صور (${photos.length})` : "إرفاق صورة"}
                  </button>
                  {photos.slice(-3).map((a: any) => (
                    <a key={a.id} href={a.file_url} target="_blank" rel="noreferrer">
                      <img src={a.file_url} alt="" className="h-9 w-9 rounded-lg object-cover border border-slate-200" />
                    </a>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ))}

      {/* نافذة إسناد مهمة */}
      {assignFor && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={() => setAssignFor(null)}>
          <div className="w-full rounded-t-3xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-1 text-lg font-bold">إسناد مهمة</h3>
            <p className="mb-3 text-xs text-slate-400">{assignFor.article_text} × {assignFor.quantite}</p>
            <div className="mb-3 grid grid-cols-3 gap-2">
              {(["design", "print", "photo"] as const).map((t) => (
                <button key={t} onClick={() => setTaskType(t)}
                  className={"rounded-xl py-2.5 text-sm font-bold " + (taskType === t ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600")}>
                  {TYPE_LABEL[t]}
                </button>
              ))}
            </div>
            <div className="mb-3 grid grid-cols-2 gap-2">
              {workers.map((w) => (
                <button key={w.id} onClick={() => setAssignee(w.id)}
                  className={"rounded-xl border px-3 py-2.5 text-sm font-bold " + (assignee === w.id ? "border-rose-500 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-700")}>
                  {w.name}
                </button>
              ))}
            </div>
            <button onClick={assign} disabled={!assignee || busy}
              className="w-full rounded-2xl bg-rose-600 py-4 text-lg font-bold text-white disabled:opacity-40">
              {busy ? "جارٍ الإسناد…" : "إسناد المهمة"}
            </button>
            <p className="mt-2 text-center text-xs text-slate-400">ستظهر المهمة فوراً في «مهامي» عند المسند إليه</p>
          </div>
        </div>
      )}
    </main>
  );
}
