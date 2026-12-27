// app/api/notify/route.ts — جسر إشعارات واتساب عبر وسيط رخيص (UltraMsg افتراضياً)
// المتغيرات في Coolify: WHATSAPP_PROVIDER=ultramsg | WHATSAPP_INSTANCE | WHATSAPP_TOKEN | NOTIFY_SECRET
// يُستدعى: POST /api/notify { "to": "213xxxxxxxxx", "body": "..." } مع ترويسة x-notify-secret
import { NextResponse } from "next/server";
import { getServiceSupabase, isAuthorizedNotifyRequest } from "@/lib/pushServer";
import { getSessionAccount } from "@/lib/authServer";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const hasSecret = isAuthorizedNotifyRequest(req);
    if (!hasSecret) {
      const me = await getSessionAccount();
      const isAdmin = me && (me.group_type === "admin" || Boolean(me.permissions?.view_admin));
      if (!isAdmin) {
        return NextResponse.json(
          { error: "غير مصرح — يتطلب جلسة أدمن أو NOTIFY_SECRET" },
          { status: 401 }
        );
      }
    }
    const { to, body } = await req.json();
    if (!to || !body) return NextResponse.json({ error: "to و body مطلوبان" }, { status: 400 });

    const db = getServiceSupabase();
    const { data: cfg } = await db.from("settings").select("value").eq("key", "notify").maybeSingle();
    const phones: string[] = cfg?.value?.whatsapp_phones ?? [];

    const targets = to === "all" ? phones : [to];
    const results: any[] = [];
    for (const t of targets) {
      const r = await sendWhatsApp(t, body);
      results.push({ to: t, ok: r.ok, detail: r.detail });
    }
    return NextResponse.json({ sent: results.filter((x) => x.ok).length, results });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

async function sendWhatsApp(to: string, body: string) {
  const provider = process.env.WHATSAPP_PROVIDER ?? "ultramsg";
  const token = process.env.WHATSAPP_TOKEN!;
  const instance = process.env.WHATSAPP_INSTANCE!;
  if (!token || !instance) return { ok: false, detail: "WHATSAPP_TOKEN/WHATSAPP_INSTANCE غير مضبوطين في Coolify" };
  const base = provider === "ultramsg"
    ? `https://api.ultramsg.com/${instance}/messages/chat`
    : `https://api.callmebot.com/whatsapp.php`;
  const endpoint = provider === "ultramsg"
    ? `${base}?token=${token}&to=${to}&body=${encodeURIComponent(body)}`
    : `${base}?phone=${to}&text=${encodeURIComponent(body)}&apikey=${token}`;
  const res = await fetch(endpoint, { method: "GET" });
  return { ok: res.ok, detail: `${res.status}` };
}
