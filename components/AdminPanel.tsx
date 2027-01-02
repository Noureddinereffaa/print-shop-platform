"use client";
import AccountsPanel from "@/components/AccountsPanel";
import ListsSection from "@/components/admin/AdminListsSection";
import TeamSection from "@/components/admin/AdminTeamSection";
import CatalogSection from "@/components/admin/AdminCatalogSection";
import CustomersSection from "@/components/admin/AdminCustomersSection";
import SystemSection from "@/components/admin/AdminSystemSection";
import ProductFormModal from "@/components/admin/ProductFormModal";
import BomModal from "@/components/admin/BomModal";
import { useAdminPanel } from "@/components/admin/useAdminPanel";
import { StockRow } from "@/lib/shop";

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
  const ap = useAdminPanel({ me, channels, users, stock, products, auditLogs, onReload, onFlash });
  const { sub, setSub, prodFormOpen, bomProd } = ap;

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
        <AccountsPanel channels={channels} users={users} userSpecialties={ap.userSpecialties} onFlash={onFlash} />
      )}

      {sub === "lists" && <ListsSection ap={ap} />}
      {sub === "team" && <TeamSection ap={ap} />}
      {sub === "catalog" && <CatalogSection ap={ap} />}
      {sub === "customers" && <CustomersSection ap={ap} />}
      {sub === "system" && <SystemSection ap={ap} />}

      {prodFormOpen && <ProductFormModal ap={ap} />}
      {bomProd && <BomModal ap={ap} />}
    </div>
  );
}
