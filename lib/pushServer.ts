import webpush from "web-push";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

export function getServiceSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, key, { auth: { persistSession: false } });
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// مشددة: NOTIFY_SECRET إلزامي (لا same-origin ولا سماح بغياب السر)
// تُستخدم فقط للمسارات الخادمية: /api/notify و /api/cron/reminders
export function isAuthorizedNotifyRequest(req: Request): boolean {
  const secret = process.env.NOTIFY_SECRET;
  if (!secret) {
    console.error("[notify-auth] NOTIFY_SECRET غير مضبوط — ارفض الطلب");
    return false;
  }
  const headerSecret = req.headers.get("x-notify-secret");
  const url = new URL(req.url);
  const querySecret = url.searchParams.get("secret");
  if (headerSecret && safeEqual(headerSecret, secret)) return true;
  if (querySecret && safeEqual(querySecret, secret)) return true;
  return false;
}

export async function sendWebPushToUsers({
  userIds,
  title,
  body,
  link = "/impression",
  tag = "printshop-notif",
  insertNotification = true,
  notifType = "push_alert",
}: {
  userIds: string[];
  title: string;
  body: string;
  link?: string;
  tag?: string;
  insertNotification?: boolean;
  notifType?: string;
}) {
  const uniqueUserIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueUserIds.length === 0) return { ok: true, sent: 0, failed: 0, cleaned: 0, configured: true };

  const db = getServiceSupabase();

  if (insertNotification) {
    await db.from("notifications").insert(
      uniqueUserIds.map((uid) => ({
        user_id: uid,
        type: notifType,
        title,
        body,
        link,
      }))
    );
  }

  const pub = process.env.VAPID_PUBLIC_KEY ?? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? "mailto:admin@printshop.local";

  if (!pub || !priv) {
    return { ok: true, sent: 0, failed: 0, cleaned: 0, configured: false };
  }

  webpush.setVapidDetails(subject, pub, priv);

  const { data: subs } = await db
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth_token")
    .in("user_id", uniqueUserIds);

  if (!subs || subs.length === 0) {
    return { ok: true, sent: 0, failed: 0, cleaned: 0, configured: true };
  }

  const payload = JSON.stringify({ title, body, link, tag });
  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];

  for (const s of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: s.endpoint,
          keys: { p256dh: s.p256dh, auth: s.auth_token },
        },
        payload
      );
      sent++;
    } catch (err: any) {
      failed++;
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        expiredIds.push(s.id);
      }
    }
  }

  if (expiredIds.length > 0) {
    await db.from("push_subscriptions").delete().in("id", expiredIds);
  }

  return { ok: true, sent, failed, cleaned: expiredIds.length, configured: true };
}
