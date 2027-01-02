export type AccountGroup = "admin" | "commercial" | "serigraphe" | "other";

export interface AccountPermissions {
  view_impression: boolean;
  view_serigraphie: boolean;
  view_dashboard_summary: boolean;
  view_dashboard_stock: boolean;
  view_admin: boolean;
  create_orders: boolean;
  edit_orders: boolean;
  edit_others_orders: boolean;
  change_etat: boolean;
  complete_order: boolean;
  delete_or_archive: boolean;
  upload_assets: boolean;
  record_defective: boolean;
  manage_stock: boolean;
  see_costs: boolean;
  override_stock: boolean;
  export_csv: boolean;
}

export interface AppAccountSession {
  id: string;
  username: string;
  label: string;
  group_type: AccountGroup;
  pin_length: number;
  permissions: AccountPermissions;
  allowed_channel_ids: string[];
  linked_user_id: string | null;
  active: boolean;
  last_login_at?: string | null;
}

export const GROUP_LABELS: Record<AccountGroup, string> = {
  admin: "الإدارة (Admin)",
  commercial: "كومرسيال",
  serigraphe: "سيريغرافي",
  other: "العاملون الآخرون",
};

export const GROUP_LABEL = GROUP_LABELS;

export const GROUP_BADGE: Record<AccountGroup, string> = {
  admin: "bg-rose-100 text-rose-800 border border-rose-200",
  commercial: "bg-indigo-100 text-indigo-800 border border-indigo-200",
  serigraphe: "bg-amber-100 text-amber-800 border border-amber-200",
  other: "bg-emerald-100 text-emerald-800 border border-emerald-200",
};

export const PERMISSION_META: { key: keyof AccountPermissions; label: string; section: "pages" | "actions" }[] = [
  { key: "view_impression", label: "دخول صفحة Impression", section: "pages" },
  { key: "view_serigraphie", label: "دخول صفحة Sérigraphie", section: "pages" },
  { key: "view_dashboard_summary", label: "دخول الملخص والتشغيل", section: "pages" },
  { key: "view_dashboard_stock", label: "دخول تبويب المخزون", section: "pages" },
  { key: "view_admin", label: "دخول الإدارة والحسابات", section: "pages" },
  { key: "create_orders", label: "إنشاء طلبات وأصناف", section: "actions" },
  { key: "edit_orders", label: "تعديل الطلبات والملاحظات", section: "actions" },
  { key: "edit_others_orders", label: "تعديل طلبات الآخرين", section: "actions" },
  { key: "change_etat", label: "تغيير حالة المنتج (Etat)", section: "actions" },
  { key: "complete_order", label: "إتمام الطلب كاملاً / إعادة فتح", section: "actions" },
  { key: "delete_or_archive", label: "حذف صنف أو أرشفة طلب", section: "actions" },
  { key: "upload_assets", label: "رفع صور وفيديو وBAT", section: "actions" },
  { key: "record_defective", label: "تسجيل المنتجات الفاسدة / التالف", section: "actions" },
  { key: "manage_stock", label: "تعديل وحركات المخزون", section: "actions" },
  { key: "see_costs", label: "رؤية أسعار التكلفة", section: "actions" },
  { key: "override_stock", label: "تجاوز نقص المخزون", section: "actions" },
  { key: "export_csv", label: "تصدير Excel / CSV", section: "actions" },
];

export const PERMISSION_ITEMS = PERMISSION_META;

export const DEFAULT_PERMISSIONS_BY_GROUP: Record<AccountGroup, AccountPermissions> = {
  admin: {
    view_impression: true,
    view_serigraphie: true,
    view_dashboard_summary: true,
    view_dashboard_stock: true,
    view_admin: true,
    create_orders: true,
    edit_orders: true,
    edit_others_orders: true,
    change_etat: true,
    complete_order: true,
    delete_or_archive: true,
    upload_assets: true,
    record_defective: true,
    manage_stock: true,
    see_costs: true,
    override_stock: true,
    export_csv: true,
  },
  commercial: {
    view_impression: true,
    view_serigraphie: true,
    view_dashboard_summary: true,
    view_dashboard_stock: false,
    view_admin: false,
    create_orders: true,
    edit_orders: true,
    edit_others_orders: false,
    change_etat: true,
    complete_order: true,
    delete_or_archive: false,
    upload_assets: true,
    record_defective: false,
    manage_stock: false,
    see_costs: false,
    override_stock: false,
    export_csv: true,
  },
  serigraphe: {
    view_impression: false,
    view_serigraphie: true,
    view_dashboard_summary: false,
    view_dashboard_stock: true,
    view_admin: false,
    create_orders: false,
    edit_orders: false,
    edit_others_orders: false,
    change_etat: true,
    complete_order: true,
    delete_or_archive: false,
    upload_assets: true,
    record_defective: true,
    manage_stock: false,
    see_costs: false,
    override_stock: false,
    export_csv: false,
  },
  other: {
    view_impression: true,
    view_serigraphie: true,
    view_dashboard_summary: false,
    view_dashboard_stock: false,
    view_admin: false,
    create_orders: false,
    edit_orders: true,
    edit_others_orders: false,
    change_etat: true,
    complete_order: false,
    delete_or_archive: false,
    upload_assets: true,
    record_defective: true,
    manage_stock: false,
    see_costs: false,
    override_stock: false,
    export_csv: false,
  },
};

export function firstAllowedRoute(perms: Partial<AccountPermissions> | null | undefined): string {
  if (!perms) return "/impression";
  if (perms.view_impression) return "/impression";
  if (perms.view_serigraphie) return "/serigraphie";
  if (perms.view_dashboard_summary || perms.view_dashboard_stock || perms.view_admin) return "/dashboard";
  return "/impression";
}
