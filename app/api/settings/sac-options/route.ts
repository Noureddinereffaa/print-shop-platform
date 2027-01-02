import { NextResponse } from "next/server";
import { getSessionAccount } from "@/lib/authServer";
import { getServiceSupabase } from "@/lib/pushServer";
import { SAC_COLORS, SAC_DIMS, SAC_FAMILIES } from "@/lib/shop";

export const dynamic = "force-dynamic";

const KIND_MAP = {
  family: { key: "sac_families", defaults: SAC_FAMILIES },
  dim: { key: "sac_dims", defaults: SAC_DIMS },
  color: { key: "sac_colors", defaults: SAC_COLORS },
} as const;

type SacKind = keyof typeof KIND_MAP;

export async function POST(req: Request) {
  const me = await getSessionAccount();
  if (!me) {
    return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
  }
  if (!me.permissions.create_orders && !me.permissions.manage_stock && !me.permissions.view_admin && me.group_type !== "admin") {
    return NextResponse.json({ error: "لا تملك صلاحية إضافة خيارات جديدة" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const kind = String(body.kind ?? "") as SacKind;
    const rawValue = String(body.value ?? "").trim();

    if (!(kind in KIND_MAP)) {
      return NextResponse.json({ error: "نوع الخيار غير صالح" }, { status: 400 });
    }
    if (!rawValue || rawValue.length > 60) {
      return NextResponse.json({ error: "يرجى إدخال قيمة صالحة" }, { status: 400 });
    }

    const { key, defaults } = KIND_MAP[kind];
    const db = getServiceSupabase();

    const { data: existingRow } = await db
      .from("settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();

    const existingList: string[] = Array.isArray(existingRow?.value?.options)
      ? existingRow.value.options.map((x: any) => String(x).trim()).filter(Boolean)
      : [...defaults];

    const normalizedTarget = rawValue.toLowerCase();
    const duplicate = existingList.find((x) => x.toLowerCase() === normalizedTarget);
    const nextOptions = duplicate ? existingList : [...existingList, rawValue];
    const finalValue = duplicate ?? rawValue;

    if (!duplicate) {
      const { error } = await db
        .from("settings")
        .upsert({ key, value: { options: nextOptions } }, { onConflict: "key" });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({ ok: true, value: finalValue, options: nextOptions });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "خطأ غير متوقع" }, { status: 500 });
  }
}
