import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

// قائمة الحسابات النشطة لشاشة الدخول فقط (بدون أي hashes أو صلاحيات)
export async function GET() {
  try {
    const db = getServiceSupabase();
    const { data, error } = await db
      .from("app_accounts")
      .select("id, username, label, group_type, pin_length, sort_order, locked_until")
      .eq("active", true)
      .order("sort_order", { ascending: true });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ accounts: data ?? [] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
