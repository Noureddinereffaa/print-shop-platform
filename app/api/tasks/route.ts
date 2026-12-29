import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/pushServer";
import { getSessionAccount } from "@/lib/authServer";
import {
  syncTasksForCreatedLines,
  syncTasksOnOrderCompleted,
  TaskStatus,
  TaskType,
  upsertWorkflowTask,
} from "@/lib/taskEngine";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await getSessionAccount();
  if (!me) {
    return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
  }

  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? "";
  const type = url.searchParams.get("type") ?? "";
  const scope = url.searchParams.get("scope") ?? "all"; // mine | unassigned | all

  const db = getServiceSupabase();
  let query = db
    .from("tasks")
    .select(
      `
      id, order_id, order_line_id, assignee_id, type, status, title, unassigned_reason,
      priority, notes, done_qty, actual_waste, started_at, finished_at, created_at, updated_at, dedupe_key,
      assignee:users!tasks_assignee_id_fkey(id, name, role),
      order_line:order_lines!tasks_order_line_id_fkey(
        id, order_id, article_text, quantite, qty_detail, origin, technique, etat, design_state
      ),
      order:orders!tasks_order_id_fkey(
        id, order_no, date, due_date, priority, etat, print_status, print_count,
        channel_id, customer_id, photographer_id,
        customers(name),
        channels(name, color)
      )
    `
    )
    .order("created_at", { ascending: false })
    .limit(400);

  if (status) query = query.eq("status", status);
  if (type) query = query.eq("type", type);
  if (scope === "mine" && me.linked_user_id) {
    query = query.eq("assignee_id", me.linked_user_id);
  } else if (scope === "unassigned") {
    query = query.is("assignee_id", null).in("status", ["open", "started"]);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const tasks = data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const summary = {
    total: tasks.length,
    open: tasks.filter((t: any) => t.status === "open").length,
    started: tasks.filter((t: any) => t.status === "started").length,
    unassigned: tasks.filter((t: any) => !t.assignee_id && (t.status === "open" || t.status === "started")).length,
    mineOpen: me.linked_user_id
      ? tasks.filter((t: any) => t.assignee_id === me.linked_user_id && (t.status === "open" || t.status === "started")).length
      : 0,
    doneToday: tasks.filter((t: any) => t.status === "done" && String(t.finished_at ?? "").slice(0, 10) === today).length,
  };

  return NextResponse.json({ tasks, summary });
}

export async function PATCH(req: Request) {
  const me = await getSessionAccount();
  if (!me) {
    return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const id = String(body.id ?? "").trim();
    if (!id) return NextResponse.json({ error: "id مطلوب" }, { status: 400 });

    const db = getServiceSupabase();
    const { data: cur, error: curErr } = await db
      .from("tasks")
      .select("*, order:orders!tasks_order_id_fkey(created_by_account_id)")
      .eq("id", id)
      .maybeSingle();
    if (curErr || !cur) return NextResponse.json({ error: "المهمة غير موجودة" }, { status: 404 });

    const ownerAccountId = (cur as any).order?.created_by_account_id ?? null;
    if (
      me.group_type === "commercial" &&
      !(me.permissions as any)?.edit_others_orders &&
      ownerAccountId &&
      ownerAccountId !== me.id
    ) {
      return NextResponse.json({ error: "لا يمكنك تعديل مهمة لطلب أدخله كومرسيال آخر" }, { status: 403 });
    }

    const isAdminOrCommercial = me.group_type === "admin" || me.group_type === "commercial" || me.permissions.edit_orders;
    const isAssignee = Boolean(me.linked_user_id && cur.assignee_id === me.linked_user_id);

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };

    if (body.assignee_id !== undefined) {
      if (!isAdminOrCommercial && !me.permissions.change_etat) {
        return NextResponse.json({ error: "لا تملك صلاحية إسناد المهام" }, { status: 403 });
      }
      const nextAssignee = body.assignee_id ? String(body.assignee_id) : null;
      patch.assignee_id = nextAssignee;
      patch.unassigned_reason = nextAssignee ? null : "تم إلغاء الإسناد يدوياً";
    }

    if (body.status !== undefined) {
      const nextStatus = String(body.status) as TaskStatus;
      if (!["open", "started", "done", "cancelled"].includes(nextStatus)) {
        return NextResponse.json({ error: "حالة غير صالحة" }, { status: 400 });
      }
      if (!isAdminOrCommercial && !isAssignee && !me.permissions.change_etat) {
        return NextResponse.json({ error: "لا تملك صلاحية تعديل حالة هذه المهمة" }, { status: 403 });
      }
      patch.status = nextStatus;
      if (nextStatus === "started" && !cur.started_at) patch.started_at = new Date().toISOString();
      if (nextStatus === "done") patch.finished_at = new Date().toISOString();
      if (nextStatus === "open") patch.finished_at = null;
    }

    if (body.notes !== undefined) patch.notes = String(body.notes ?? "").trim() || null;
    if (body.done_qty !== undefined) patch.done_qty = body.done_qty === null ? null : Number(body.done_qty);
    if (body.actual_waste !== undefined) patch.actual_waste = body.actual_waste === null ? null : Number(body.actual_waste);

    const { data: updated, error } = await db.from("tasks").update(patch).eq("id", id).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ ok: true, task: updated });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "خطأ غير متوقع" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const me = await getSessionAccount();
  if (!me) {
    return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const db = getServiceSupabase();

    if (body.action === "sync") {
      // Idempotent sync of active orders into workflow tasks
      const { data: activeOrders, error: ordErr } = await db
        .from("orders")
        .select(
          `
          id, priority, etat, photographer_id,
          customers(name),
          order_lines(id, order_id, article_text, quantite, qty_detail, origin, technique, etat, design_state, infographe_id, serigraphe_id, photographer_id)
        `
        )
        .eq("archived", false)
        .in("etat", ["en_attente", "en_cours"])
        .order("date", { ascending: false })
        .limit(120);

      if (ordErr) return NextResponse.json({ error: ordErr.message }, { status: 500 });

      let syncedOrders = 0;
      for (const o of activeOrders ?? []) {
        const custName = (o as any).customers?.name ?? "زبون";
        const lines = ((o as any).order_lines ?? []) as any[];
        if (lines.length === 0) continue;

        const openLines = lines.filter((l) => l.etat !== "finie" && l.etat !== "annule");
        if (openLines.length > 0) {
          await syncTasksForCreatedLines(db, {
            orderId: o.id,
            customerName: custName,
            priority: o.priority,
            lines: openLines,
          });
        }
        // If order lines are all finie while order is still open or photographer waiting
        if (openLines.length === 0 && o.etat === "finie" && o.photographer_id) {
          await syncTasksOnOrderCompleted(db, {
            orderId: o.id,
            customerName: custName,
            photographerId: o.photographer_id,
            priority: o.priority,
            lines,
          });
        }
        syncedOrders++;
      }

      return NextResponse.json({ ok: true, syncedOrders });
    }

    // Manual task creation linked to an existing order line
    const orderLineId = String(body.order_line_id ?? "").trim();
    const type = (String(body.type ?? "print") as TaskType);
    if (!orderLineId || !["design", "print", "photo"].includes(type)) {
      return NextResponse.json({ error: "order_line_id و type مطلوبان" }, { status: 400 });
    }
    const { data: line } = await db
      .from("order_lines")
      .select("id, order_id, article_text")
      .eq("id", orderLineId)
      .maybeSingle();
    if (!line) return NextResponse.json({ error: "الصنف غير موجود" }, { status: 404 });

    const dedupeKey = `manual:${type}:${orderLineId}:${body.assignee_id || "unassigned"}`;
    await upsertWorkflowTask(db, {
      order_id: line.order_id,
      order_line_id: line.id,
      type,
      assignee_id: body.assignee_id || null,
      status: "open",
      title: String(body.title ?? "").trim() || line.article_text,
      unassigned_reason: body.assignee_id ? null : "مهمة يدوية غير مسندة",
      priority: body.priority ?? "normal",
      dedupe_key: dedupeKey,
    });

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message ?? "خطأ غير متوقع" }, { status: 500 });
  }
}
