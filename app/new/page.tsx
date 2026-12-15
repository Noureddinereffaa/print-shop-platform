"use client";
// app/new/page.tsx — إنشاء طلب جديد (الوضع المفتوح: المستخدم الفاعل من الإعدادات)
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/me";
import SmartInput, { type SmartOption } from "@/components/SmartInput";

type Line = {
  product_id: string | null;
  article_text: string;
  quantite: number | string;
  technique: string;
  remarque: string;
  external_to: string;
};

const TECHNIQUES = ["Impression", "Sérigraphie", "Photo", "Sous-traitance"];
const emptyLine = (): Line => ({
  product_id: null, article_text: "", quantite: "",
  technique: "Impression", remarque: "", external_to: "",
});

export default function NewOrderPage() {
  const router = useRouter();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [channels, setChannels] = useState<any[]>([]);
  const [channelId, setChannelId] = useState("");
  const [customer, setCustomer] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [urgent, setUrgent] = useState(false);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [me, setMeS] = useState<any>(null);
  const [destinations, setDestinations] = useState<string[]>([
    "Offset", "Découpe", "Pelliculage", "Broderie", "Fabricant T-shirt", "Fabricant sacs", "Autre"
  ]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    (async () => {
      const { data: ch } = await supabase.from("channels").select("id, name, color").eq("active", true);
      setChannels(ch ?? []);
      if (ch?.length) setChannelId(ch[0].id);
      const { data: cfg } = await supabase.from("settings").select("value").eq("key", "envoyer_pour").maybeSingle();
      if (cfg?.value?.options?.length) setDestinations(cfg.value.options);
      const u = await getMe();
      setMeS(u);
      if (!u) setErr("لا مستخدمين بعد — نفّذ الجزء 24 (بذور المستخدمين)");
    })();
  }, []);

  const fetchProducts = async (q: string): Promise<SmartOption[]> => {
    const { data } = await supabase
      .from("products").select("id, name, unit, category, attributes_json")
      .ilike("name", `%${q}%`).limit(8);
    return (data ?? []).map((p: any) => ({
      id: p.id, title: p.name,
      subtitle: `تكلفة ${p.attributes_json?.sous_traitant_cost ?? "—"} دج`
        + (p.attributes_json?.min_qty ? ` • أدنى ${p.attributes_json.min_qty}` : ""),
      raw: p,
    }));
  };
  const fetchCustomers = async (q: string): Promise<SmartOption[]> => {
    const { data } = await supabase
      .from("customers").select("id, name").ilike("name", `%${q}%`).limit(8);
    return (data ?? []).map((c: any) => ({ id: c.id, title: c.name, raw: c }));
  };

  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  const valid = useMemo(() =>
    !!channelId && !!(customerId || customer.trim()) && !!me
      && lines.every((l) => l.article_text.trim() && Number(l.quantite) > 0),
  [channelId, customerId, customer, lines, me]);

  const submit = async () => {
    setErr(""); setSaving(true);
    try {
      let custId = customerId;
      if (!custId) {
        const { data: c, error: ce } = await supabase
          .from("customers").insert({ name: customer.trim() }).select("id").single();
        if (ce) throw ce;
        custId = c.id;
      }
      const { data: ord, error: oe } = await supabase
        .from("orders")
        .insert({
          date, channel_id: channelId, customer_id: custId,
          commercial_id: me.id, priority: urgent ? "urgent" : "normal",
          etat: "en_attente",
        })
        .select("id, order_no").single();
      if (oe) throw oe;
      const { error: le } = await supabase.from("order_lines").insert(
        lines.map((l) => ({
          order_id: ord.id,
          product_id: l.product_id,
          article_text: l.article_text.trim(),
          quantite: Number(l.quantite),
          technique: l.technique,
          remarque: l.remarque.trim() || null,
          attributes: l.external_to ? { envoyer_pour: l.external_to.trim() } : {},
          etat: "en_attente",
          origin: l.technique === "Sérigraphie" ? "serigraphie" : "impression",
        }))
      );
      if (le) throw le;
      router.push("/impression");
    } catch (e: any) {
      setErr(e.message ?? JSON.stringify(e));
    } finally { setSaving(false); }
  };

  return (
    <main className="mx-auto max-w-3xl px-3 pb-28 py-4 sm:px-6">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-xl font-bold">طلب جديد</h1>
        {me && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500">بصفتك: {me.name}</span>}
      </div>

      {err && <div className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</div>}

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-500">Canal</label>
            <select value={channelId} onChange={(e) => setChannelId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5">
              {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <SmartInput label="Client" fetchOptions={fetchCustomers} value={customer}
              onValueChange={(v) => { setCustomer(v); setCustomerId(null); }}
              onSelect={(o) => setCustomerId(o.id)}
              placeholder="ابحث أو اكتب اسماً جديداً" />
          </div>
        </div>
        <button type="button" onClick={() => setUrgent(!urgent)}
          className={"mt-3 rounded-full px-4 py-1.5 text-xs font-bold " + (urgent ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-500")}>
          {urgent ? "🔥 Urgent" : "Normal"}
        </button>
      </section>

      {lines.map((l, i) => (
        <section key={i} className="mb-3 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-rose-600">سطر {i + 1}</span>
            {lines.length > 1 && (
              <button type="button" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}
                className="text-xs text-slate-400 hover:text-rose-600">حذف</button>
            )}
          </div>
          <SmartInput label="Article" fetchOptions={fetchProducts} value={l.article_text}
            onValueChange={(v) => setLine(i, { article_text: v, product_id: null })}
            onSelect={(o) => setLine(i, { article_text: o.title, product_id: o.id })}
            placeholder="ابحث في الكتالوج (202 صنفاً)…" />
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Quantité</label>
              <input type="number" min={1} value={l.quantite} onChange={(e) => setLine(i, { quantite: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5" placeholder="0" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500">Déstiner à</label>
              <select value={l.technique} onChange={(e) => setLine(i, { technique: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5">
                {TECHNIQUES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="mb-1 block text-xs font-semibold text-slate-500">Envoyer pour</label>
              <select value={l.external_to} onChange={(e) => setLine(i, { external_to: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 bg-white">
                <option value="">—</option>
                {destinations.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-2">
            <label className="mb-1 block text-xs font-semibold text-slate-500">Remarque</label>
            <input value={l.remarque} onChange={(e) => setLine(i, { remarque: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5" placeholder="اختياري" />
          </div>
        </section>
      ))}

      <button type="button" onClick={() => setLines((ls) => [...ls, emptyLine()])}
        className="mb-4 w-full rounded-2xl border-2 border-dashed border-slate-300 py-3 text-sm font-bold text-slate-500 hover:border-rose-400 hover:text-rose-600">
        + إضافة سطر
      </button>

      <div className="fixed inset-x-3 bottom-20 z-40 sm:static sm:w-full">
        <button type="button" disabled={!valid || saving} onClick={submit}
          className="w-full rounded-2xl bg-rose-600 py-4 text-center text-lg font-bold text-white shadow-lg disabled:opacity-40">
          {saving ? "جارٍ الحفظ…" : "حفظ الطلب"}
        </button>
      </div>
    </main>
  );
}
