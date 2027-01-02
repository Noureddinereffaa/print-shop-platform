import { NextResponse } from "next/server";
import { getSessionAccount } from "@/lib/authServer";
import { getServiceSupabase } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const me = await getSessionAccount();
  if (!me || (!me.permissions.view_admin && me.group_type !== "admin")) {
    return null;
  }
  return me;
}

export async function DELETE(req: Request) {
  const me = await requireAdmin();
  if (!me) return NextResponse.json({ error: "غير مصرح — للأدمن فقط" }, { status: 403 });

  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ error: "معرف العضو مطلوب" }, { status: 400 });

    const db = getServiceSupabase();

    // البحث عن عضو بديل لإسناد الطلبات/المهام غير القابلة للـ NULL إن وجدت
    const { data: fallbackUser } = await db
      .from("users")
      .select("id")
      .neq("id", id)
      .eq("active", true)
      .limit(1)
      .maybeSingle();

    // فك الارتباطات الاختيارية أولاً
    await Promise.all([
      db.from("order_lines").update({ infographe_id: null }).eq("infographe_id", id),
      db.from("order_lines").update({ serigraphe_id: null }).eq("serigraphe_id", id),
      db.from("order_lines").update({ photographer_id: null }).eq("photographer_id", id),
      db.from("stock_moves").update({ user_id: null }).eq("user_id", id),
      db.from("assets").update({ uploaded_by: null }).eq("uploaded_by", id),
      db.from("status_log").update({ user_id: null }).eq("user_id", id),
      db.from("audit_log").update({ user_id: null }).eq("user_id", id),
      db.from("app_accounts").update({ linked_user_id: null }).eq("linked_user_id", id),
    ]);

    if (fallbackUser?.id) {
      await Promise.all([
        db.from("orders").update({ commercial_id: fallbackUser.id }).eq("commercial_id", id),
        db.from("tasks").update({ assignee_id: fallbackUser.id }).eq("assignee_id", id),
      ]);
    }

    const { error } = await db.from("users").delete().eq("id", id);
    if (error) {
      return NextResponse.json(
        { error: "تعذر حذف العضو لارتباطه بسجلات قائمة. يمكنك تعطيله مؤقتاً أو حذف السجلات المرتبطة." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "خطأ غير متوقع" }, { status: 500 });
  }
}
