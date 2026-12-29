import type { SupabaseClient } from "@supabase/supabase-js";

export type TaskType = "design" | "print" | "photo";
export type TaskStatus = "open" | "started" | "done" | "cancelled";

export const TASK_TYPE_LABEL: Record<TaskType, string> = {
  design: "تصميم (Infographe)",
  print: "طباعة / إنتاج",
  photo: "تصوير (Vidéographe)",
};

export const TASK_TYPE_STYLE: Record<TaskType, string> = {
  design: "bg-indigo-50 text-indigo-700 border-indigo-200",
  print: "bg-amber-50 text-amber-800 border-amber-200",
  photo: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  open: "مفتوحة",
  started: "قيد التنفيذ",
  done: "مكتملة",
  cancelled: "ملغاة",
};

export const TASK_STATUS_STYLE: Record<TaskStatus, string> = {
  open: "bg-slate-100 text-slate-700 border-slate-200",
  started: "bg-amber-100 text-amber-800 border-amber-300",
  done: "bg-emerald-100 text-emerald-800 border-emerald-300",
  cancelled: "bg-rose-50 text-rose-700 border-rose-200",
};

export interface TaskSyncLineInput {
  id: string;
  order_id: string;
  article_text?: string | null;
  quantite?: number | null;
  qty_detail?: string | null;
  origin?: string | null;
  technique?: string | null;
  etat?: string | null;
  design_state?: string | null;
  infographe_id?: string | null;
  serigraphe_id?: string | null;
  photographer_id?: string | null;
}

export interface UpsertTaskParams {
  order_id: string;
  order_line_id: string;
  type: TaskType;
  assignee_id: string | null;
  status?: TaskStatus;
  title?: string | null;
  unassigned_reason?: string | null;
  priority?: string | null;
  dedupe_key: string;
  started_at?: string | null;
  finished_at?: string | null;
  preserveIfDone?: boolean;
}

/**
 * Idempotent upsert keyed by `dedupe_key` to prevent duplicate tasks
 * under repeated status changes, retries, or concurrent requests.
 */
export async function upsertWorkflowTask(db: SupabaseClient, params: UpsertTaskParams) {
  const now = new Date().toISOString();
  if (params.preserveIfDone) {
    const { data: existing } = await db
      .from("tasks")
      .select("id, status")
      .eq("dedupe_key", params.dedupe_key)
      .maybeSingle();
    if (existing?.status === "done") {
      // Only update assignee/title if needed, keep done status intact
      await db
        .from("tasks")
        .update({
          assignee_id: params.assignee_id,
          unassigned_reason: params.assignee_id ? null : params.unassigned_reason ?? null,
          updated_at: now,
        })
        .eq("id", existing.id);
      return;
    }
  }

  const row: Record<string, any> = {
    order_id: params.order_id,
    order_line_id: params.order_line_id,
    type: params.type,
    assignee_id: params.assignee_id,
    title: params.title ?? null,
    unassigned_reason: params.assignee_id ? null : params.unassigned_reason ?? "لم يتم تعيين مسؤول",
    priority: params.priority ?? "normal",
    dedupe_key: params.dedupe_key,
    updated_at: now,
  };
  if (params.status) row.status = params.status;
  if (params.started_at !== undefined) row.started_at = params.started_at;
  if (params.finished_at !== undefined) row.finished_at = params.finished_at;

  await db.from("tasks").upsert(row, { onConflict: "dedupe_key" });
}

export async function syncTasksForCreatedLines(
  db: SupabaseClient,
  opts: {
    orderId: string;
    customerName: string;
    priority?: string | null;
    infographeId?: string | null;
    lines: TaskSyncLineInput[];
  }
) {
  const now = new Date().toISOString();
  for (const l of opts.lines) {
    const qtyTxt = l.qty_detail && l.qty_detail !== "غير محدد" ? l.qty_detail : String(l.quantite ?? "");
    const titleBase = `${opts.customerName} — ${l.article_text ?? "صنف"}${qtyTxt ? ` (×${qtyTxt})` : ""}`;
    const infId = l.infographe_id ?? opts.infographeId ?? null;

    await upsertWorkflowTask(db, {
      order_id: opts.orderId,
      order_line_id: l.id,
      type: "design",
      assignee_id: infId,
      status: "open",
      title: `تصميم: ${titleBase}`,
      unassigned_reason: infId ? null : "في انتظار تعيين Infographe",
      priority: opts.priority ?? "normal",
      dedupe_key: `design:${l.id}`,
      preserveIfDone: true,
    });

    if ((l.origin === "serigraphie" || l.technique === "Sérigraphie") && l.serigraphe_id) {
      await upsertWorkflowTask(db, {
        order_id: opts.orderId,
        order_line_id: l.id,
        type: "print",
        assignee_id: l.serigraphe_id,
        status: l.etat === "en_cours" ? "started" : "open",
        started_at: l.etat === "en_cours" ? now : null,
        title: `سيريغرافي: ${titleBase}`,
        priority: opts.priority ?? "normal",
        dedupe_key: `print:${l.id}`,
        preserveIfDone: true,
      });
    }
  }
}

export async function syncTasksOnDesignApproved(
  db: SupabaseClient,
  opts: {
    orderId: string;
    customerName: string;
    priority?: string | null;
    lines: TaskSyncLineInput[];
  }
) {
  const now = new Date().toISOString();
  const lineIds = opts.lines.map((l) => l.id);
  if (lineIds.length > 0) {
    await db
      .from("tasks")
      .update({ status: "done", finished_at: now, updated_at: now })
      .in("order_line_id", lineIds)
      .eq("type", "design")
      .neq("status", "done");
  }

  for (const l of opts.lines) {
    if (l.etat === "finie" || l.etat === "annule") continue;
    const isSer = l.origin === "serigraphie" || l.technique === "Sérigraphie";
    const qtyTxt = l.qty_detail && l.qty_detail !== "غير محدد" ? l.qty_detail : String(l.quantite ?? "");
    const titleBase = `${opts.customerName} — ${l.article_text ?? "صنف"}${qtyTxt ? ` (×${qtyTxt})` : ""}`;
    await upsertWorkflowTask(db, {
      order_id: opts.orderId,
      order_line_id: l.id,
      type: "print",
      assignee_id: isSer ? (l.serigraphe_id ?? null) : null,
      status: l.etat === "en_cours" ? "started" : "open",
      started_at: l.etat === "en_cours" ? now : null,
      title: `${isSer ? "سيريغرافي" : "طباعة"}: ${titleBase}`,
      unassigned_reason: isSer
        ? l.serigraphe_id
          ? null
          : "في انتظار تعيين Sérigraphe"
        : "جاهز للطباعة (Impression)",
      priority: opts.priority ?? "normal",
      dedupe_key: `print:${l.id}`,
      preserveIfDone: true,
    });
  }
}

export async function syncTasksOnLineEtat(
  db: SupabaseClient,
  opts: {
    line: TaskSyncLineInput;
    newEtat: string;
    customerName?: string;
    priority?: string | null;
  }
) {
  const now = new Date().toISOString();
  const { line, newEtat } = opts;

  if (newEtat === "imprime") {
    await db
      .from("tasks")
      .update({ status: "done", finished_at: now, updated_at: now })
      .eq("order_line_id", line.id)
      .eq("type", "print")
      .in("status", ["open", "started"]);
  } else if (newEtat === "en_cours") {
    const isSer = line.origin === "serigraphie" || line.technique === "Sérigraphie";
    const qtyTxt = line.qty_detail && line.qty_detail !== "غير محدد" ? line.qty_detail : String(line.quantite ?? "");
    const titleBase = `${opts.customerName ?? ""} — ${line.article_text ?? "صنف"}${qtyTxt ? ` (×${qtyTxt})` : ""}`;
    await upsertWorkflowTask(db, {
      order_id: line.order_id,
      order_line_id: line.id,
      type: "print",
      assignee_id: isSer ? (line.serigraphe_id ?? null) : null,
      status: "started",
      started_at: now,
      title: `${isSer ? "سيريغرافي" : "طباعة"}: ${titleBase}`,
      unassigned_reason: isSer
        ? line.serigraphe_id
          ? null
          : "في انتظار تعيين Sérigraphe"
        : "قيد الطباعة (Impression)",
      priority: opts.priority ?? "normal",
      dedupe_key: `print:${line.id}`,
      preserveIfDone: true,
    });
  } else if (newEtat === "finie") {
    await db
      .from("tasks")
      .update({ status: "done", finished_at: now, updated_at: now })
      .eq("order_line_id", line.id)
      .in("status", ["open", "started"]);
  } else if (newEtat === "annule") {
    await db
      .from("tasks")
      .update({ status: "cancelled", updated_at: now })
      .eq("order_line_id", line.id)
      .in("status", ["open", "started"]);
  } else if (newEtat === "en_attente") {
    await db
      .from("tasks")
      .update({ status: "open", finished_at: null, updated_at: now })
      .eq("order_line_id", line.id)
      .eq("type", "print")
      .eq("status", "done");
  }
}

export async function syncTasksOnOrderCompleted(
  db: SupabaseClient,
  opts: {
    orderId: string;
    customerName: string;
    photographerId?: string | null;
    priority?: string | null;
    lines: TaskSyncLineInput[];
  }
) {
  const now = new Date().toISOString();
  const lineIds = opts.lines.map((l) => l.id);
  if (lineIds.length > 0) {
    await db
      .from("tasks")
      .update({ status: "done", finished_at: now, updated_at: now })
      .in("order_line_id", lineIds)
      .in("type", ["design", "print"])
      .in("status", ["open", "started"]);
  }

  const firstLine = opts.lines[0];
  if (!firstLine) return;

  await upsertWorkflowTask(db, {
    order_id: opts.orderId,
    order_line_id: firstLine.id,
    type: "photo",
    assignee_id: opts.photographerId || null,
    status: "open",
    title: `تصوير (Vidéographe): ${opts.customerName} (${opts.lines.length} صنف)`,
    unassigned_reason: opts.photographerId ? null : "في انتظار تعيين Vidéographe",
    priority: opts.priority ?? "normal",
    dedupe_key: `photo:${opts.orderId}`,
    preserveIfDone: true,
  });
}
