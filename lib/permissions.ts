// lib/permissions.ts — تعريف الصلاحيات الديناميكية وأنواع الحسابات

export type AccountGroup = "admin" | "commercial" | "serigraphe" | "other";

export interface AccountPermissions {
  view_impression: boolean;
  view_serigraphie: boolean;
  view_dashboard_summary: boolean;
  view_dashboard_stock: boolean;
  view_admin: boolean;
  create_orders: boolean;
  edit_orders: boolean;
  change_etat: boolean;
  complete_order: boolean;
  delete_or_archive: boolean;
  upload_assets: boolean;
  manage_stock: boolean;
  see_costs: boolean;
  override_stock: boolean;
  export_csv: boolean;
}

export interface SessionAccount {
  id: string;
  username: string;
  label: string;
  group_type: AccountGroup;
  pin_length: number;
  permissions: AccountPermissions;
  allowed_channel_ids: string[] | null;
  linked_user_id: string | null;
  active: boolean;
  last_login_at?: string | null;
}

export const PERMISSION_META: {
  key: keyof AccountPermissions;
  label: string;
  section: "pages" | "actions";
}[] = [
  // صلاحيات الصفحات
  { key: "view_impression", label: "صفحة 1: Impression", section: "pages" },
  { key: "view_serigraphie", label: "صفحة 2: Sérigraphie", section: "pages" },
  { key: "view_dashboard_summary", label: "الملخص والتشغيل", section: "pages" },
  { key: "view_dashboard_stock", label: "تبويب المخزون", section: "pages" },
  { key: "view_admin", label: "لوحة الإدارة والتحكم", section: "pages" },
  // صلاحيات العمليات الحساسة
  { key: "create_orders", label: "إنشاء طلبات / أصناف", section: "actions" },
  { key: "edit_orders", label: "تعديل الطلبات والملاحظات والمصمم", section: "actions" },
  { key: "change_etat", label: "تغيير حالة الصنف (Etat)", section: "actions" },
  { key: "complete_order", label: "إتمام الطلب كاملاً / إعادة الفتح", section: "actions" },
  { key: "delete_or_archive", label: "حذف صنف أو أرشفة طلب", section: "actions" },
  { key: "upload_assets", label: "رفع صور / فيديو / BAT PDF", section: "actions" },
  { key: "manage_stock", label: "توريد / صرف / جرد المخزون", section: "actions" },
  { key: "see_costs", label: "إظهار أسعار التكلفة", section: "actions" },
  { key: "override_stock", label: "تجاوز نقص المخزون", section: "actions" },
  { key: "export_csv", label: "تصدير Excel/CSV", section: "actions" },
];

export const GROUP_LABEL: Record<AccountGroup, string> = {
  admin: "الإدارة (Admin)",
  commercial: "كومرسيال (Commercial)",
  serigraphe: "سيريغرافي (Sérigraphe)",
  other: "العاملون الآخرون (Équipe)",
};

export const GROUP_BADGE: Record<AccountGroup, string> = {
  admin: "bg-rose-600 text-white",
  commercial: "bg-indigo-600 text-white",
  serigraphe: "bg-amber-500 text-white",
  other: "bg-slate-700 text-white",
};

export const DEFAULT_PERMISSIONS: AccountPermissions = {
  view_impression: true,
  view_serigraphie: true,
  view_dashboard_summary: true,
  view_dashboard_stock: true,
  view_admin: false,
  create_orders: true,
  edit_orders: true,
  change_etat: true,
  complete_order: true,
  delete_or_archive: false,
  upload_assets: true,
  manage_stock: false,
  see_costs: false,
  override_stock: false,
  export_csv: true,
};

export function normalizePermissions(raw: any, group: AccountGroup): AccountPermissions {
  if (group === "admin") {
    return {
      view_impression: true,
      view_serigraphie: true,
      view_dashboard_summary: true,
      view_dashboard_stock: true,
      view_admin: true,
      create_orders: true,
      edit_orders: true,
      change_etat: true,
      complete_order: true,
      delete_or_archive: true,
      upload_assets: true,
      manage_stock: true,
      see_costs: true,
      override_stock: true,
      export_csv: true,
    };
  }
  const obj = raw && typeof raw === "object" ? raw : {};
  const out: any = {};
  for (const m of PERMISSION_META) {
    out[m.key] = Boolean(obj[m.key] ?? DEFAULT_PERMISSIONS[m.key]);
  }
  return out as AccountPermissions;
}

export function getHomeRouteForAccount(acc: { group_type: AccountGroup; permissions: AccountPermissions }): string {
  const p = acc.permissions;
  if (p.view_impression) return "/impression";
  if (p.view_serigraphie) return "/serigraphie";
  if (p.view_dashboard_summary) return "/dashboard?tab=summary";
  if (p.view_dashboard_stock) return "/dashboard?tab=stock";
  if (p.view_admin) return "/dashboard?tab=admin";
  return "/impression";
}
