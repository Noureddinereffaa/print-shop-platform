import { NextResponse } from "next/server";
import { getSessionAccount } from "@/lib/authServer";
import { getServiceSupabase } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const me = await getSessionAccount();
  if (!me) {
    return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
  }
  const orderId = params?.id;
  if (!orderId || !UUID_RE.test(orderId)) {
    return NextResponse.json({ error: "معرّف الطلب غير صالح" }, { status: 400 });
  }

  const db = getServiceSupabase();
  const [{ data: order, error: oe }, { data: logs, error: le }] = await Promise.all([
    db
      .from("orders")
      .select("id, order_no, print_status, print_count, last_printed_at, last_printed_by, last_printed_by_account_id")
      .eq("id", orderId)
      .maybeSingle(),
    db
      .from("order_print_logs")
      .select("id, order_id, printed_at, user_id, account_id, account_label, print_type, reason, result, error_message, users(name)")
      .eq("order_id", orderId)
      .order("printed_at", { ascending: false })
      .limit(50),
  ]);

  if (oe || le) {
    return NextResponse.json({ error: (oe ?? le)?.message ?? "خطأ قاعدة البيانات" }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, order, logs: logs ?? [] });
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const me = await getSessionAccount();
  if (!me) {
    return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
  }
  const orderId = params?.id;
  if (!orderId || !UUID_RE.test(orderId)) {
    return NextResponse.json({ error: "معرّف الطلب غير صالح" }, { status: 400 });
  }

  try {
    const body = await req.json();
    const result = body?.result === "failed" ? "failed" : "success";
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";
    const errorMessage = typeof body?.errorMessage === "string" ? body.errorMessage.trim().slice(0, 300) : null;
    const idempotencyKey =
      typeof body?.idempotencyKey === "string" && body.idempotencyKey.trim()
        ? body.idempotencyKey.trim().slice(0, 120)
        : null;

    const db = getServiceSupabase();

    // التحقق من وجود سبب عند إعادة الطباعة (مع استثناء الطلبات المكررة بنفس idempotencyKey)
    if (result === "success") {
      let alreadyRecorded = false;
      if (idempotencyKey) {
        const { data: dup } = await db
          .from("order_print_logs")
          .select("id")
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();
        if (dup) alreadyRecorded = true;
      }
      if (!alreadyRecorded) {
        const { data: cur } = await db
          .from("orders")
          .select("print_count")
          .eq("id", orderId)
          .maybeSingle();
        if (!cur) {
          return NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 });
        }
        if (Number(cur.print_count ?? 0) > 0 && !reason) {
          return NextResponse.json(
            { error: "يرجى تحديد سبب إعادة الطباعة" },
            { status: 400 }
          );
        }
      }
    }

    const { data, error } = await db.rpc("record_order_print", {
      p_order_id: orderId,
      p_user_id: me.linked_user_id ?? null,
      p_account_id: me.id,
      p_account_label: me.label,
      p_reason: reason || null,
      p_result: result,
      p_error_message: errorMessage,
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const resObj = (data ?? {}) as any;
    if (resObj.ok === false) {
      return NextResponse.json({ error: resObj.error ?? "تعذّر تسجيل الطباعة" }, { status: 400 });
    }

    if (result === "success") {
      const nowIso = new Date().toISOString();
      await db
        .from("tasks")
        .update({ status: "done", finished_at: nowIso, updated_at: nowIso })
        .eq("order_id", orderId)
        .eq("type", "print")
        .in("status", ["open", "started"]);
    }

    return NextResponse.json(resObj);
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "خطأ غير متوقع" }, { status: 500 });
  }
}
