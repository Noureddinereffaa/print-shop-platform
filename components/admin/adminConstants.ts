// components/admin/adminConstants.ts — ثوابت لوحة الإدارة
export const ROLES = [
  { id: "manager", label: "مدير (Manager)" },
  { id: "commercial", label: "تجاري (Commercial)" },
  { id: "infographe", label: "مصمم (Infographe)" },
  { id: "serigraphe", label: "سيريغرافي (Sérigraphe)" },
  { id: "photographer", label: "تصوير (Video/Photo)" },
  { id: "storekeeper", label: "أمين مخزن (Storekeeper)" },
];

export const CONS_TYPES = [
  { id: "per_unit", label: "لكل قطعة (per_unit)" },
  { id: "per_n_units", label: "كل ورقة تعطي N قطعة (yield)" },
  { id: "per_area", label: "حسب المساحة م² (per_area)" },
  { id: "fixed", label: "ثابت لكل طلب (fixed)" },
];
