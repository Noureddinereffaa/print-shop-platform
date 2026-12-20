"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fmtNum, StockRow } from "@/lib/shop";
import AccountsPanel from "@/components/AccountsPanel";

const ROLES = [
  { id: "manager", label: "مدير (Manager)" },
  { id: "commercial", label: "تجاري (Commercial)" },
  { id: "infographe", label: "مصمم (Infographe)" },
  { id: "serigraphe", label: "سيريغرافي (Sérigraphe)" },
  { id: "photographer", label: "تصوير (Video/Photo)" },
  { id: "storekeeper", label: "أمين مخزن (Storekeeper)" },
];

const CONS_TYPES = [
  { id: "per_unit", label: "لكل قطعة (per_unit)" },
  { id: "per_n_units", label: "كل ورقة تعطي N قطعة (yield)" },
  { id: "per_area", label: "حسب المساحة م² (per_area)" },
  { id: "fixed", label: "ثابت لكل طلب (fixed)" },
];

export default function AdminPanel({
  me,
  channels,
  users,
  stock,
  products,
  auditLogs,
  onReload,
  onFlash,
}: {
  me: any | null;
  channels: any[];
  users: any[];
  stock: StockRow[];
  products: any[];
  auditLogs: any[];
  onReload: () => void;
  onFlash: (msg: string) => void;
}) {
  const [sub, setSub] = useState<"accounts" | "lists" | "team" | "catalog" | "customers" | "system">("accounts");
  const isManager = Boolean(me?.permissions?.see_costs ?? me?.role === "manager");

  // Settings rows
  const [shopCfg, setShopCfg] = useState<any>({ name: "المطبعة", timezone: "Africa/Algiers" });
  const [orderCfg, setOrderCfg] = useState<any>({ prefix: "CMD", daily_reset: true });
  const [stockCfg, setStockCfg] = useState<any>({ default_min: 0, adjust_requires_reason: true });
  const [notifyCfg, setNotifyCfg] = useState<any>({
    notify_on: ["order_created", "line_finished", "stock_low"],
    whatsapp_provider: "ultramsg",
    whatsapp_phones: [],
  });
  const [techList, setTechList] = useState<string[]>([]);
  const [envList, setEnvList] = useState<string[]>([]);
  const [newTech, setNewTech] = useState("");
  const [newEnv, setNewEnv] = useState("");
  const [newPhone, setNewPhone] = useState("");

  // Channels
  const [newChName, setNewChName] = useState("");
  const [newChColor, setNewChColor] = useState("#e11d48");

  // Users
  const [newUser, setNewUser] = useState({ name: "", role: "infographe", phone: "" });
  const [editUserId, setEditUserId] = useState<string | null>(null);
  const [editUserForm, setEditUserForm] = useState({ name: "", role: "infographe", phone: "" });

  // Catalog & BOM
  const [prodSearch, setProdSearch] = useState("");
  const [prodFormOpen, setProdFormOpen] = useState(false);
  const [editProd, setEditProd] = useState<any | null>(null);
  const [prodForm, setProdForm] = useState({
    name: "",
    category: "Impression",
    default_technique: "Impression",
    unit: "pcs",
    min_qty: "",
    sous_traitant_cost: "",
  });
  const [bomProd, setBomProd] = useState<any | null>(null);
  const [bomLines, setBomLines] = useState<any[]>([]);
  const [bomVerId, setBomVerId] = useState<string | null>(null);
  const [newBom, setNewBom] = useState({ stock_item_id: "", consumption_type: "per_unit", value: "1", waste_pct: "0" });

  // Customers & Archive
  const [custQuery, setCustQuery] = useState("");
  const [customers, setCustomers] = useState<any[]>([]);
  const [editCustId, setEditCustId] = useState<string | null>(null);
  const [editCustForm, setEditCustForm] = useState({ name: "", phone: "", notes: "" });
  const [newCust, setNewCust] = useState({ name: "", phone: "" });
  const [archivedOrders, setArchivedOrders] = useState<any[]>([]);
  const [auditFilter, setAuditFilter] = useState("");

  const loadSettingsAndExtra = useCallback(async () => {
    const [{ data: sets }, { data: arch }] = await Promise.all([
      supabase.from("settings").select("*"),
      supabase.from("orders").select("id, order_no, date, etat, customers(name), channels(name)").eq("archived", true).order("date", { ascending: false }).limit(50),
    ]);
    for (const s of sets ?? []) {
      if (s.key === "shop") setShopCfg(s.value ?? {});
      if (s.key === "order_no") setOrderCfg(s.value ?? {});
      if (s.key === "stock_alerts") setStockCfg(s.value ?? {});
      if (s.key === "notify") setNotifyCfg({ notify_on: [], whatsapp_phones: [], ...(s.value ?? {}) });
      if (s.key === "techniques") setTechList(s.value?.options ?? []);
      if (s.key === "envoyer_pour") setEnvList(s.value?.options ?? []);
    }
    setArchivedOrders(arch ?? []);
  }, []);

  const loadCustomers = useCallback(async (q: string) => {
    let query = supabase.from("customers").select("*").order("name").limit(40);
    if (q.trim()) query = query.ilike("name", `%${q.trim()}%`);
    const { data } = await query;
    setCustomers(data ?? []);
  }, []);

  useEffect(() => {
    loadSettingsAndExtra();
  }, [loadSettingsAndExtra]);

  useEffect(() => {
    if (sub === "customers") loadCustomers(custQuery);
  }, [sub, custQuery, loadCustomers]);

  const saveSetting = async (key: string, value: any, label: string) => {
    const { error } = await supabase.from("settings").upsert({ key, value }, { onConflict: "key" });
    if (error) onFlash("خطأ: " + error.message);
    else {
      onFlash(`تم حفظ ${label} ✓`);
      loadSettingsAndExtra();
    }
  };

  // BOM loader
  const openBomModal = async (p: any) => {
    setBomProd(p);
    setBomLines([]);
    setBomVerId(null);
    let { data: variant } = await supabase.from("product_variants").select("id").eq("product_id", p.id).limit(1).maybeSingle();
    if (!variant) {
      const { data: createdVar } = await supabase.from("product_variants").insert({ product_id: p.id, attributes: {} }).select("id").single();
      variant = createdVar;
    }
    if (!variant) return;
    let { data: ver } = await supabase.from("bom_versions").select("id").eq("variant_id", variant.id).eq("active", true).limit(1).maybeSingle();
    if (!ver) {
      const { data: createdVer } = await supabase.from("bom_versions").insert({ variant_id: variant.id, version_no: 1, active: true }).select("id").single();
      ver = createdVer;
    }
    if (!ver) return;
    setBomVerId(ver.id);
    const { data: lines } = await supabase.from("bom_lines").select("*").eq("bom_version_id", ver.id);
    setBomLines(lines ?? []);
    if (stock.length && !newBom.stock_item_id) {
      setNewBom((b) => ({ ...b, stock_item_id: stock[0].id }));
    }
  };

  const filteredProds = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => !q || `${p.name} ${p.category ?? ""} ${p.default_technique}`.toLowerCase().includes(q));
  }, [products, prodSearch]);

  const filteredAudit = useMemo(() => {
    const q = auditFilter.trim().toLowerCase();
    return auditLogs.filter((a) => !q || `${a.table_name} ${a.field} ${a.old_value ?? ""} ${a.new_value ?? ""}`.toLowerCase().includes(q));
  }, [auditLogs, auditFilter]);

  return (
    <div className="space-y-4">
      {/* شريط الأقسام الفرعية للإعدادات */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        {[
          { id: "accounts", label: "🔐 الحسابات والصلاحيات (PIN)" },
          { id: "lists", label: "🎨 القنوات والتقنيات والقوائم" },
          { id: "team", label: `👥 الطاقم والأدوار (${users.length})` },
          { id: "catalog", label: `📦 الكتالوج والوصفات BOM (${products.length})` },
          { id: "customers", label: "🧾 العملاء والأرشيف" },
          { id: "system", label: "⚙ النظام والإشعارات والتدقيق" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSub(t.id as any)}
            className={
              "rounded-xl px-3 py-1.5 text-xs font-bold transition " +
              (sub === t.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ================= 0. حسابات الدخول PIN والصلاحيات ================= */}
      {sub === "accounts" && (
        <AccountsPanel channels={channels} users={users} onFlash={onFlash} />
      )}

      {/* ================= 1. القنوات والتقنيات والقوائم ================= */}
      {sub === "lists" && (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* القنوات */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">القنوات ({channels.length})</div>
            <div className="mb-3 max-h-64 space-y-1.5 overflow-y-auto">
              {channels.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={c.color || "#64748b"}
                      onChange={async (e) => {
                        await supabase.from("channels").update({ color: e.target.value }).eq("id", c.id);
                        onReload();
                      }}
                      className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
                      title="تغيير اللون"
                    />
                    <span className={"font-bold " + (!c.active ? "text-slate-400 line-through" : "text-slate-800")}>{c.name}</span>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from("channels").update({ active: !c.active }).eq("id", c.id);
                      onReload();
                    }}
                    className={"rounded-lg px-2 py-0.5 text-[10px] font-bold " + (c.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-500")}
                  >
                    {c.active ? "نشط" : "معطل"}
                  </button>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newChName.trim()) return;
                const { error } = await supabase.from("channels").insert({ name: newChName.trim(), color: newChColor, active: true });
                if (error) onFlash("خطأ: " + error.message);
                else {
                  setNewChName("");
                  onFlash("تمت إضافة القناة ✓");
                  onReload();
                }
              }}
              className="flex gap-1.5"
            >
              <input value={newChName} onChange={(e) => setNewChName(e.target.value)} placeholder="قناة جديدة..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <input type="color" value={newChColor} onChange={(e) => setNewChColor(e.target.value)} className="h-8 w-9 rounded-lg border border-slate-200" />
              <button className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>

          {/* التقنيات Déstiner à */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">التقنيات — Déstiner à ({techList.length})</div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {techList.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                  {t}
                  <button
                    onClick={() => saveSetting("techniques", { options: techList.filter((x) => x !== t) }, "التقنيات")}
                    className="text-slate-400 hover:text-rose-600"
                    title="حذف"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTech.trim() || techList.includes(newTech.trim())) return;
                saveSetting("techniques", { options: [...techList, newTech.trim()] }, "التقنيات");
                setNewTech("");
              }}
              className="flex gap-1.5"
            >
              <input value={newTech} onChange={(e) => setNewTech(e.target.value)} placeholder="تقنية جديدة..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>

          {/* الأعمال الخارجية Envoyer pour */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">إرسال لـ — Envoyer pour ({envList.length})</div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {envList.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                  {t}
                  <button
                    onClick={() => saveSetting("envoyer_pour", { options: envList.filter((x) => x !== t) }, "قائمة الإرسال")}
                    className="text-amber-500 hover:text-rose-600"
                    title="حذف"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newEnv.trim() || envList.includes(newEnv.trim())) return;
                saveSetting("envoyer_pour", { options: [...envList, newEnv.trim()] }, "قائمة الإرسال");
                setNewEnv("");
              }}
              className="flex gap-1.5"
            >
              <input value={newEnv} onChange={(e) => setNewEnv(e.target.value)} placeholder="مورد / ورشة خارجية..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>
        </div>
      )}

      {/* ================= 2. الطاقم والأدوار ================= */}
      {sub === "team" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <div className="mb-3 text-sm font-extrabold text-slate-800">إدارة أعضاء الفريق ({users.length})</div>
            <div className="space-y-1.5">
              {users.map((u) => (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  {editUserId === u.id ? (
                    <div className="flex flex-1 flex-wrap items-center gap-1.5">
                      <input value={editUserForm.name} onChange={(e) => setEditUserForm({ ...editUserForm, name: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold" />
                      <select value={editUserForm.role} onChange={(e) => setEditUserForm({ ...editUserForm, role: e.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs">
                        {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                      </select>
                      <input value={editUserForm.phone} onChange={(e) => setEditUserForm({ ...editUserForm, phone: e.target.value })} placeholder="هاتف واتساب" className="w-32 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs" />
                      <button
                        onClick={async () => {
                          await supabase.from("users").update({
                            name: editUserForm.name.trim(),
                            role: editUserForm.role,
                            phone: editUserForm.phone.trim() || null,
                          }).eq("id", u.id);
                          setEditUserId(null);
                          onFlash("تم تحديث العضو ✓");
                          onReload();
                        }}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        حفظ
                      </button>
                      <button onClick={() => setEditUserId(null)} className="text-slate-400">إلغاء</button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-800">{u.name}</span>
                        <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          {ROLES.find((r) => r.id === u.role)?.label ?? u.role}
                        </span>
                        {u.phone && <span className="font-mono text-[11px] text-slate-500">📱 {u.phone}</span>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setEditUserId(u.id);
                            setEditUserForm({ name: u.name, role: u.role, phone: u.phone ?? "" });
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:border-rose-400"
                        >
                          تعديل
                        </button>
                        <button
                          onClick={async () => {
                            await supabase.from("users").update({ active: !u.active }).eq("id", u.id);
                            onReload();
                          }}
                          className={"rounded-lg px-2 py-0.5 text-[10px] font-bold " + (u.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-500")}
                        >
                          {u.active ? "نشط" : "معطل"}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newUser.name.trim()) return;
              const { error } = await supabase.from("users").insert({
                name: newUser.name.trim(),
                role: newUser.role,
                phone: newUser.phone.trim() || null,
                active: true,
              });
              if (error) onFlash("خطأ: " + error.message);
              else {
                setNewUser({ name: "", role: "infographe", phone: "" });
                onFlash("تمت إضافة عضو الفريق ✓");
                onReload();
              }
            }}
            className="h-fit space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="text-sm font-extrabold text-slate-800">+ إضافة عامل جديد</div>
            <input required value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} placeholder="الاسم..." className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
              {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
            <input value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} placeholder="رقم الهاتف (اختياري)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            <button className="w-full rounded-xl bg-rose-600 py-2 text-xs font-extrabold text-white">إضافة للفريق</button>
          </form>
        </div>
      )}

      {/* ================= 3. الكتالوج والوصفات ================= */}
      {sub === "catalog" && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-extrabold text-slate-800">كتالوج المنتجات ووصفات الاستهلاك BOM ({filteredProds.length})</div>
              {!isManager && <div className="text-[11px] text-slate-400">أسعار التكلفة مخفية — بدّل العامل للمدير لتعديل الأسعار</div>}
            </div>
            <div className="flex gap-2">
              <input
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                placeholder="🔍 بحث في الـ 202+ منتج..."
                className="w-60 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
              />
              <button
                onClick={() => {
                  setEditProd(null);
                  setProdForm({ name: "", category: "Impression", default_technique: techList[0] ?? "Impression", unit: "pcs", min_qty: "", sous_traitant_cost: "" });
                  setProdFormOpen(true);
                }}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-extrabold text-white"
              >
                + منتج جديد
              </button>
            </div>
          </div>

          <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-100">
            {filteredProds.map((p) => {
              const a = p.attributes_json ?? {};
              return (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{p.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {p.category ?? "عام"} • {p.default_technique} • {a.min_qty ? `min ${a.min_qty}` : p.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isManager && a.sous_traitant_cost && (
                      <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[11px] font-bold text-slate-700">
                        {fmtNum(a.sous_traitant_cost)} دج
                      </span>
                    )}
                    <button
                      onClick={() => openBomModal(p)}
                      className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      🧪 وصفة BOM
                    </button>
                    <button
                      onClick={() => {
                        setEditProd(p);
                        setProdForm({
                          name: p.name,
                          category: p.category ?? "Impression",
                          default_technique: p.default_technique ?? "Impression",
                          unit: p.unit ?? "pcs",
                          min_qty: a.min_qty ? String(a.min_qty) : "",
                          sous_traitant_cost: a.sous_traitant_cost ? String(a.sous_traitant_cost) : "",
                        });
                        setProdFormOpen(true);
                      }}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:border-rose-400"
                    >
                      تعديل
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= 4. العملاء والأرشيف ================= */}
      {sub === "customers" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* العملاء */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm font-extrabold text-slate-800">قاعدة العملاء</div>
            <div className="flex gap-2">
              <input value={custQuery} onChange={(e) => setCustQuery(e.target.value)} placeholder="🔍 ابحث باسم العميل..." className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs" />
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCust.name.trim()) return;
                await supabase.from("customers").insert({ name: newCust.name.trim(), phone: newCust.phone.trim() || null });
                setNewCust({ name: "", phone: "" });
                onFlash("تمت إضافة العميل ✓");
                loadCustomers(custQuery);
              }}
              className="flex gap-1.5"
            >
              <input value={newCust.name} onChange={(e) => setNewCust({ ...newCust, name: e.target.value })} placeholder="عميل جديد..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <input value={newCust.phone} onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })} placeholder="الهاتف..." className="w-28 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">+ إضافة</button>
            </form>
            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {customers.map((c) => (
                <div key={c.id} className="py-2 text-xs">
                  {editCustId === c.id ? (
                    <div className="flex flex-wrap gap-1.5">
                      <input value={editCustForm.name} onChange={(e) => setEditCustForm({ ...editCustForm, name: e.target.value })} className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs" />
                      <input value={editCustForm.phone} onChange={(e) => setEditCustForm({ ...editCustForm, phone: e.target.value })} placeholder="هاتف" className="w-28 rounded border border-slate-300 px-2 py-1 text-xs" />
                      <button
                        onClick={async () => {
                          await supabase.from("customers").update({ name: editCustForm.name.trim(), phone: editCustForm.phone.trim() || null, notes: editCustForm.notes.trim() || null }).eq("id", c.id);
                          setEditCustId(null);
                          onFlash("تم تحديث العميل ✓");
                          loadCustomers(custQuery);
                        }}
                        className="rounded bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white"
                      >
                        حفظ
                      </button>
                      <button onClick={() => setEditCustId(null)} className="text-slate-400">إلغاء</button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-800">{c.name}</span>
                        {c.phone && <span className="mr-2 font-mono text-[11px] text-slate-500">{c.phone}</span>}
                      </div>
                      <button
                        onClick={() => {
                          setEditCustId(c.id);
                          setEditCustForm({ name: c.name, phone: c.phone ?? "", notes: c.notes ?? "" });
                        }}
                        className="rounded border border-slate-200 px-2 py-0.5 text-[10px] text-slate-600 hover:border-rose-400"
                      >
                        تعديل
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* الطلبات المؤرشفة */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm font-extrabold text-slate-800">الطلبات المؤرشفة ({archivedOrders.length})</div>
            <div className="max-h-96 space-y-1.5 overflow-y-auto">
              {archivedOrders.length === 0 && <div className="text-xs text-slate-400">لا توجد طلبات مؤرشفة حالياً</div>}
              {archivedOrders.map((o) => (
                <div key={o.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{o.customers?.name} — {o.channels?.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">{o.order_no} • {o.date}</div>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from("orders").update({ archived: false }).eq("id", o.id);
                      onFlash("تمت استعادة الطلب ✓");
                      loadSettingsAndExtra();
                    }}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white"
                  >
                    استعادة ↺
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= 5. النظام والإشعارات والتدقيق ================= */}
      {sub === "system" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* إعدادات المطبعة والترقيم والمخزون */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm font-extrabold text-slate-800">إعدادات المطبعة والترقيم والمخزون</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">اسم المطبعة</label>
                <input value={shopCfg.name ?? ""} onChange={(e) => setShopCfg({ ...shopCfg, name: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">بادئة رقم الطلب (Prefix)</label>
                <input value={orderCfg.prefix ?? "CMD"} onChange={(e) => setOrderCfg({ ...orderCfg, prefix: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">الحد الأدنى الافتراضي للمخزون</label>
                <input type="number" value={stockCfg.default_min ?? 0} onChange={(e) => setStockCfg({ ...stockCfg, default_min: Number(e.target.value) })} className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs" />
              </div>
              <label className="flex items-center gap-2 pt-5 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={Boolean(stockCfg.adjust_requires_reason)} onChange={(e) => setStockCfg({ ...stockCfg, adjust_requires_reason: e.target.checked })} className="accent-rose-600" />
                إلزام ذكر السبب عند الجرد
              </label>
            </div>
            <button
              onClick={async () => {
                await Promise.all([
                  saveSetting("shop", shopCfg, "إعدادات المحل"),
                  saveSetting("order_no", orderCfg, "الترقيم"),
                  saveSetting("stock_alerts", stockCfg, "تنبيهات المخزون"),
                ]);
              }}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white"
            >
              حفظ إعدادات النظام
            </button>
          </div>

          {/* إعدادات الإشعارات والواتساب */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm font-extrabold text-slate-800">الإشعارات وجسر الواتساب</div>
            <div className="flex flex-wrap gap-2 text-xs">
              {[
                { k: "order_created", l: "عند إنشاء طلب" },
                { k: "line_finished", l: "عند انتهاء صنف (Finie)" },
                { k: "stock_low", l: "عند نقص المخزون" },
              ].map((ev) => {
                const active = (notifyCfg.notify_on ?? []).includes(ev.k);
                return (
                  <button
                    key={ev.k}
                    type="button"
                    onClick={() => {
                      const cur = new Set(notifyCfg.notify_on ?? []);
                      if (cur.has(ev.k)) cur.delete(ev.k);
                      else cur.add(ev.k);
                      setNotifyCfg({ ...notifyCfg, notify_on: Array.from(cur) });
                    }}
                    className={"rounded-full border px-3 py-1 font-bold " + (active ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-500")}
                  >
                    {active ? "✓ " : ""}{ev.l}
                  </button>
                );
              })}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-500">أرقام واتساب المستلمة للإشعارات</label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {(notifyCfg.whatsapp_phones ?? []).map((p: string) => (
                  <span key={p} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs">
                    {p}
                    <button onClick={() => setNotifyCfg({ ...notifyCfg, whatsapp_phones: notifyCfg.whatsapp_phones.filter((x: string) => x !== p) })} className="text-rose-500">✕</button>
                  </span>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="213555..." className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-xs" />
                <button
                  type="button"
                  onClick={() => {
                    if (!newPhone.trim()) return;
                    setNotifyCfg({ ...notifyCfg, whatsapp_phones: [...(notifyCfg.whatsapp_phones ?? []), newPhone.trim()] });
                    setNewPhone("");
                  }}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold"
                >
                  + رقم
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button onClick={() => saveSetting("notify", notifyCfg, "الإشعارات")} className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white">
                حفظ الإشعارات
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/notify", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ to: "all", body: "اختبار إشعار منصة المطبعة ✓" }),
                  });
                  const data = await res.json();
                  onFlash(data.error ? `تنبيه: ${data.error}` : `تم الاختبار (${data.sent ?? 0} مرسل)`);
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"
              >
                اختبار إرسال واتساب
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/cron/reminders", { method: "POST" });
                  const data = await res.json();
                  onFlash(
                    data.error
                      ? `خطأ التذكيرات: ${data.error}`
                      : `تذكير الصور (>24س): ${data.photoRemindersSent} • أصناف ناقصة: ${data.lowStockCount}`
                  );
                }}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
              >
                تشغيل فحص التذكيرات (24 ساعة + المخزون)
              </button>
            </div>
          </div>

          {/* سجل التدقيق الكامل */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-800">سجل التدقيق الكامل (Audit Log — {filteredAudit.length})</div>
              <input value={auditFilter} onChange={(e) => setAuditFilter(e.target.value)} placeholder="فلترة السجل (table, field, value)..." className="w-64 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs" />
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto">
              {filteredAudit.length === 0 && <div className="text-xs text-slate-400">لا توجد قيود مطابقة</div>}
              {filteredAudit.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  <div>
                    <b className="text-slate-900">{a.table_name}</b> • {a.field}: <span className="text-slate-400">{a.old_value ?? "—"}</span> ← <b className="text-slate-900">{a.new_value ?? "—"}</b>
                  </div>
                  <div className="text-[10px] text-slate-400">{new Date(a.at).toLocaleString("fr-FR")}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* مودال إضافة/تعديل منتج */}
      {prodFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setProdFormOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!prodForm.name.trim()) return;
              const attrs: any = { ...(editProd?.attributes_json ?? {}) };
              if (prodForm.min_qty) attrs.min_qty = Number(prodForm.min_qty);
              else delete attrs.min_qty;
              if (isManager) {
                if (prodForm.sous_traitant_cost) attrs.sous_traitant_cost = Number(prodForm.sous_traitant_cost);
                else delete attrs.sous_traitant_cost;
              }
              const payload = {
                name: prodForm.name.trim(),
                category: prodForm.category.trim() || null,
                default_technique: prodForm.default_technique,
                unit: prodForm.unit.trim() || "pcs",
                attributes_json: attrs,
              };
              const { error } = editProd
                ? await supabase.from("products").update(payload).eq("id", editProd.id)
                : await supabase.from("products").insert(payload);
              if (error) onFlash("خطأ: " + error.message);
              else {
                setProdFormOpen(false);
                onFlash(editProd ? "تم تعديل المنتج ✓" : "تمت إضافة المنتج ✓");
                onReload();
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl"
          >
            <div className="text-sm font-extrabold">{editProd ? "تعديل منتج" : "+ إضافة منتج جديد للكتالوج"}</div>
            <input required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} placeholder="اسم المنتج" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold" />
            <div className="grid grid-cols-2 gap-2">
              <input value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })} placeholder="الفئة (Category)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <select value={prodForm.default_technique} onChange={(e) => setProdForm({ ...prodForm, default_technique: e.target.value })} className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs">
                {(techList.length ? techList : ["Impression", "Sérigraphie", "UV", "Offset"]).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <input value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })} placeholder="الوحدة (pcs)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <input type="number" value={prodForm.min_qty} onChange={(e) => setProdForm({ ...prodForm, min_qty: e.target.value })} placeholder="الحد الأدنى للكمية" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              {isManager && (
                <input type="number" step="any" value={prodForm.sous_traitant_cost} onChange={(e) => setProdForm({ ...prodForm, sous_traitant_cost: e.target.value })} placeholder="سعر التكلفة (دج) — للمدير فقط" className="col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              )}
            </div>
            <div className="flex gap-2">
              <button className="flex-1 rounded-xl bg-rose-600 py-2 text-xs font-extrabold text-white">حفظ</button>
              <button type="button" onClick={() => setProdFormOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold">إلغاء</button>
            </div>
          </form>
        </div>
      )}

      {/* مودال وصفات الاستهلاك BOM */}
      {bomProd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setBomProd(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <div className="text-sm font-extrabold">وصفة الاستهلاك (BOM): {bomProd.name}</div>
                <div className="text-[11px] text-slate-400">ربط المنتج بخامات المخزون لحساب الاستهلاك التلقائي</div>
              </div>
              <button onClick={() => setBomProd(null)} className="text-sm text-slate-400">✕</button>
            </div>

            <div className="max-h-52 space-y-1.5 overflow-y-auto">
              {bomLines.length === 0 && <div className="rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-400">لا توجد مواد مضافة في الوصفة بعد</div>}
              {bomLines.map((bl) => {
                const st = stock.find((s) => s.id === bl.stock_item_id);
                return (
                  <div key={bl.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-800">{st?.name ?? bl.stock_item_id}</span>
                      <span className="mr-2 text-[11px] text-slate-500">
                        {bl.consumption_type} • القيمة: {bl.value} • هدر: {bl.waste_pct}%
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        await supabase.from("bom_lines").delete().eq("id", bl.id);
                        openBomModal(bomProd);
                      }}
                      className="text-rose-600 hover:underline"
                    >
                      حذف
                    </button>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!bomVerId || !newBom.stock_item_id) return;
                await supabase.from("bom_lines").insert({
                  bom_version_id: bomVerId,
                  stock_item_id: newBom.stock_item_id,
                  consumption_type: newBom.consumption_type,
                  value: Number(newBom.value) || 1,
                  waste_pct: Number(newBom.waste_pct) || 0,
                });
                onFlash("تمت إضافة المادة للوصفة ✓");
                openBomModal(bomProd);
              }}
              className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3"
            >
              <select value={newBom.stock_item_id} onChange={(e) => setNewBom({ ...newBom, stock_item_id: e.target.value })} className="col-span-2 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs">
                {stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
              </select>
              <select value={newBom.consumption_type} onChange={(e) => setNewBom({ ...newBom, consumption_type: e.target.value })} className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs">
                {CONS_TYPES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <div className="flex gap-1.5">
                <input type="number" step="any" value={newBom.value} onChange={(e) => setNewBom({ ...newBom, value: e.target.value })} placeholder="القيمة" className="w-1/2 rounded-xl border border-slate-300 px-2 py-2 text-xs" />
                <input type="number" step="any" value={newBom.waste_pct} onChange={(e) => setNewBom({ ...newBom, waste_pct: e.target.value })} placeholder="هدر%" className="w-1/2 rounded-xl border border-slate-300 px-2 py-2 text-xs" />
              </div>
              <button className="col-span-2 rounded-xl bg-slate-900 py-2 text-xs font-extrabold text-white">+ إضافة للوصفة</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
