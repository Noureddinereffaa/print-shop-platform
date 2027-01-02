"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { SAC_COLORS, SAC_DIMS, SAC_FAMILIES, StockRow } from "@/lib/shop";

export function useAdminPanel(props: {
  me: any | null;
  channels: any[];
  users: any[];
  stock: StockRow[];
  products: any[];
  auditLogs: any[];
  onReload: () => void;
  onFlash: (msg: string) => void;
}) {
  const { me, channels, users, stock, products, auditLogs, onReload, onFlash } = props;
  const [sub, setSub] = useState<"accounts" | "lists" | "team" | "catalog" | "customers" | "system">("accounts");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const s = new URLSearchParams(window.location.search).get("sub");
    if (s && ["accounts", "lists", "team", "catalog", "customers", "system"].includes(s)) {
      setSub(s as any);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    sp.set("sub", sub);
    window.history.replaceState(null, "", `${window.location.pathname}?${sp.toString()}`);
  }, [sub]);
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
  const [customRoles, setCustomRoles] = useState<{ id: string; label: string; baseRole: string }[]>([]);
  const [userSpecialties, setUserSpecialties] = useState<Record<string, string>>({});
  const [sacFamilies, setSacFamilies] = useState<string[]>([...SAC_FAMILIES]);
  const [sacDims, setSacDims] = useState<string[]>([...SAC_DIMS]);
  const [sacColors, setSacColors] = useState<string[]>([...SAC_COLORS]);
  const [newTech, setNewTech] = useState("");
  const [newEnv, setNewEnv] = useState("");
  const [newSacFamily, setNewSacFamily] = useState("");
  const [newSacDim, setNewSacDim] = useState("");
  const [newSacColor, setNewSacColor] = useState("");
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
  const [prodTechFilter, setProdTechFilter] = useState("all");
  const [prodCatFilter, setProdCatFilter] = useState("all");
  const [prodBomFilter, setProdBomFilter] = useState<"all" | "with_bom" | "without_bom">("all");
  const [bomCountMap, setBomCountMap] = useState<Record<string, number>>({});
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
    const [{ data: sets }, { data: arch }, { data: vars }, { data: vers }, { data: blines }] = await Promise.all([
      supabase.from("settings").select("*"),
      supabase.from("orders").select("id, order_no, date, etat, customers(name), channels(name)").eq("archived", true).order("date", { ascending: false }).limit(50),
      supabase.from("product_variants").select("id, product_id"),
      supabase.from("bom_versions").select("id, variant_id, active").eq("active", true),
      supabase.from("bom_lines").select("id, bom_version_id"),
    ]);
    for (const s of sets ?? []) {
      if (s.key === "shop") setShopCfg(s.value ?? {});
      if (s.key === "order_no") setOrderCfg(s.value ?? {});
      if (s.key === "stock_alerts") setStockCfg(s.value ?? {});
      if (s.key === "notify") setNotifyCfg({ notify_on: [], whatsapp_phones: [], ...(s.value ?? {}) });
      if (s.key === "techniques") setTechList(s.value?.options ?? []);
      if (s.key === "envoyer_pour") setEnvList(s.value?.options ?? []);
      if (s.key === "custom_roles" && Array.isArray(s.value?.options)) setCustomRoles(s.value.options);
      if (s.key === "user_specialties" && s.value && typeof s.value === "object") setUserSpecialties(s.value);
      if (s.key === "sac_families" && Array.isArray(s.value?.options)) setSacFamilies(s.value.options);
      if (s.key === "sac_dims" && Array.isArray(s.value?.options)) setSacDims(s.value.options);
      if (s.key === "sac_colors" && Array.isArray(s.value?.options)) setSacColors(s.value.options);
    }
    setArchivedOrders(arch ?? []);

    const varToProd = new Map<string, string>();
    for (const v of vars ?? []) varToProd.set(v.id, v.product_id);
    const verToProd = new Map<string, string>();
    for (const ver of vers ?? []) {
      const pid = varToProd.get(ver.variant_id);
      if (pid) verToProd.set(ver.id, pid);
    }
    const counts: Record<string, number> = {};
    for (const bl of blines ?? []) {
      const pid = verToProd.get(bl.bom_version_id);
      if (pid) counts[pid] = (counts[pid] ?? 0) + 1;
    }
    setBomCountMap(counts);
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

  const prodCategories = useMemo(() => {
    const s = new Set<string>();
    for (const p of products) if (p.category) s.add(p.category);
    return Array.from(s).sort();
  }, [products]);

  const bomStats = useMemo(() => {
    const withBom = products.filter((p) => (bomCountMap[p.id] ?? 0) > 0).length;
    return {
      total: products.length,
      withBom,
      withoutBom: products.length - withBom,
      categories: prodCategories.length,
    };
  }, [products, bomCountMap, prodCategories.length]);

  const filteredProds = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodTechFilter !== "all" && p.default_technique !== prodTechFilter) return false;
      if (prodCatFilter !== "all" && (p.category ?? "") !== prodCatFilter) return false;
      const bCount = bomCountMap[p.id] ?? 0;
      if (prodBomFilter === "with_bom" && bCount === 0) return false;
      if (prodBomFilter === "without_bom" && bCount > 0) return false;
      if (q && !`${p.name} ${p.category ?? ""} ${p.default_technique ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, prodSearch, prodTechFilter, prodCatFilter, prodBomFilter, bomCountMap]);

  const filteredAudit = useMemo(() => {
    const q = auditFilter.trim().toLowerCase();
    return auditLogs.filter((a) => !q || `${a.table_name} ${a.field} ${a.old_value ?? ""} ${a.new_value ?? ""}`.toLowerCase().includes(q));
  }, [auditLogs, auditFilter]);

  return {
    sub, setSub, isManager,
    me, channels, users, stock, products, auditLogs, onReload, onFlash,
    shopCfg, setShopCfg, orderCfg, setOrderCfg, stockCfg, setStockCfg, notifyCfg, setNotifyCfg,
    techList, envList, customRoles, setCustomRoles, userSpecialties, setUserSpecialties, sacFamilies, sacDims, sacColors,
    newTech, setNewTech, newEnv, setNewEnv, newSacFamily, setNewSacFamily, newSacDim, setNewSacDim, newSacColor, setNewSacColor, newPhone, setNewPhone,
    newChName, setNewChName, newChColor, setNewChColor,
    newUser, setNewUser, editUserId, setEditUserId, editUserForm, setEditUserForm,
    prodSearch, setProdSearch, prodTechFilter, setProdTechFilter, prodCatFilter, setProdCatFilter,
    prodBomFilter, setProdBomFilter, bomCountMap, prodCategories, bomStats,
    prodFormOpen, setProdFormOpen, editProd, setEditProd, prodForm, setProdForm,
    bomProd, setBomProd, bomLines, bomVerId, newBom, setNewBom,
    custQuery, setCustQuery, customers, editCustId, setEditCustId, editCustForm, setEditCustForm, newCust, setNewCust,
    archivedOrders, auditFilter, setAuditFilter,
    loadSettingsAndExtra, loadCustomers, saveSetting, openBomModal, filteredProds, filteredAudit,
  };
}

export type AdminPanelController = ReturnType<typeof useAdminPanel>;
