import { NextResponse } from "next/server";
import { getServiceSupabase, isAuthorizedNotifyRequest, sendWebPushToUsers } from "@/lib/pushServer";
import { getSessionAccount } from "@/lib/authServer";

export const dynamic = "force-dynamic";

async function runReminders(req: Request) {
  if (!isAuthorizedNotifyRequest(req)) {
    const me = await getSessionAccount();
    const isAdmin = me && (me.group_type === "admin" || Boolean(me.permissions?.view_admin));
    if (!isAdmin) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    }
  }

  const db = getServiceSupabase();
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const minCutoffIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();

  // 1) البحث عن طلبات Finie معيّن لها مصوّر بدون أي مرفق (من 24 ساعة حتى 14 يوماً لتفادي إزعاج الطلبات المؤرشفة القديمة)
  const { data: finieLines } = await db
    .from("order_lines")
    .select("id, article_text, quantite, qty_detail, photographer_id, origin, created_at, orders(order_no, customers(name)), assets(id)")
    .eq("etat", "finie")
    .not("photographer_id", "is", null)
    .gte("created_at", minCutoffIso)
    .limit(400);

  const withoutPhotos = (finieLines ?? []).filter((l: any) => (l.assets?.length ?? 0) === 0);
  let photoRemindersSent = 0;

  if (withoutPhotos.length > 0) {
    const lineIds = withoutPhotos.map((l: any) => l.id);
    const [{ data: logs }, { data: recentNotifs }] = await Promise.all([
      db
        .from("status_log")
        .select("order_line_id, at")
        .in("order_line_id", lineIds)
        .eq("new_etat", "finie")
        .order("at", { ascending: false }),
      db
        .from("notifications")
        .select("user_id, title, created_at")
        .eq("type", "photo_reminder_24h")
        .gte("created_at", minCutoffIso),
    ]);

    const finishedAtMap = new Map<string, string>();
    for (const row of logs ?? []) {
      if (!finishedAtMap.has(row.order_line_id)) finishedAtMap.set(row.order_line_id, row.at);
    }

    const recentKeys = new Set((recentNotifs ?? []).map((n: any) => `${n.user_id}::${n.title}`));

    const dueLines = withoutPhotos.filter((l: any) => {
      const doneAt = finishedAtMap.get(l.id) ?? l.created_at;
      return doneAt <= cutoffIso && doneAt >= minCutoffIso;
    });

    for (const l of dueLines) {
      const orderObj: any = Array.isArray(l.orders) ? l.orders[0] : l.orders;
      const custObj: any = Array.isArray(orderObj?.customers) ? orderObj.customers[0] : orderObj?.customers;
      const customerName = custObj?.name ?? "";
      const title = `تذكير تصوير (>24س): ${customerName}`;
      const dedupeKey = `${l.photographer_id}::${title}`;
      if (recentKeys.has(dedupeKey)) continue;
      recentKeys.add(dedupeKey);

      await sendWebPushToUsers({
        userIds: [l.photographer_id],
        title,
        body: `الصنف "${l.article_text}" منتهٍ منذ أكثر من 24 ساعة ولم تُرفع صورته بعد`,
        link: l.origin === "serigraphie" ? "/serigraphie" : "/impression",
        tag: `photo-${l.id}`,
        notifType: "photo_reminder_24h",
      });
      photoRemindersSent++;
    }
  }

  // 2) تنبيه نقص المخزون للمديرين (مرة واحدة كل 24 ساعة باستخدام الجداول/المناظير الفعلية stock_balances + stock_reserved)
  const [{ data: items }, { data: bals }, { data: resv }, { data: managers }, { data: recentStock }] = await Promise.all([
    db.from("stock_items").select("id, name, min_qty, unit"),
    db.from("stock_balances").select("item_id, on_hand_qty"),
    db.from("stock_reserved").select("item_id, reserved_qty"),
    db.from("users").select("id").eq("role", "manager").eq("active", true),
    db
      .from("notifications")
      .select("id")
      .eq("type", "stock_low_digest")
      .gte("created_at", cutoffIso)
      .limit(1),
  ]);

  const bMap = new Map((bals ?? []).map((b: any) => [b.item_id, Number(b.on_hand_qty ?? 0)]));
  const rMap = new Map((resv ?? []).map((r: any) => [r.item_id, Number(r.reserved_qty ?? 0)]));
  const lowItems = (items ?? []).filter((s: any) => {
    const avail = (bMap.get(s.id) ?? 0) - (rMap.get(s.id) ?? 0);
    return avail <= Number(s.min_qty ?? 0);
  });
  let stockAlertSent = false;

  if (lowItems.length > 0 && (!recentStock || recentStock.length === 0) && (managers?.length ?? 0) > 0) {
    const names = lowItems
      .slice(0, 4)
      .map((s: any) => s.name)
      .join("، ");
    await sendWebPushToUsers({
      userIds: (managers ?? []).map((m: any) => m.id),
      title: `تنبيه مخزون: ${lowItems.length} صنف تحت الحد الأدنى`,
      body: `${names}${lowItems.length > 4 ? ` و${lowItems.length - 4} أخرى` : ""}`,
      link: "/dashboard?tab=stock",
      tag: "stock-low-digest",
      notifType: "stock_low_digest",
    });
    stockAlertSent = true;
  }

  return NextResponse.json({
    ok: true,
    photoRemindersSent,
    lowStockCount: lowItems.length,
    stockAlertSent,
  });
}

export async function GET(req: Request) {
  try {
    return await runReminders(req);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    return await runReminders(req);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
