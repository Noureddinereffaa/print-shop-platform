import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getServiceSupabase();
    const { data, error } = await db
      .from("app_accounts")
      .select("id, username, label, group_type, pin_length, sort_order")
      .eq("active", true)
      .order("sort_order", { ascending: true });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(
      { accounts: data ?? [] },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
