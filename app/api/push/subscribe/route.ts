import { NextResponse } from "next/server";
import { getServiceSupabase } from "@/lib/pushServer";
import { getSessionAccount } from "@/lib/authServer";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const me = await getSessionAccount();
    if (!me) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

    const { userId, subscription } = await req.json();
    const endpoint = subscription?.endpoint;
    const p256dh = subscription?.keys?.p256dh;
    const auth = subscription?.keys?.auth;

    if (!userId || !endpoint || !p256dh || !auth || !String(endpoint).startsWith("https://")) {
      return NextResponse.json({ error: "بيانات الاشتراك غير مكتملة" }, { status: 400 });
    }

    const db = getServiceSupabase();
    const { error } = await db.from("push_subscriptions").upsert(
      {
        user_id: userId,
        endpoint,
        p256dh,
        auth_token: auth,
        user_agent: req.headers.get("user-agent") ?? null,
      },
      { onConflict: "endpoint" }
    );

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const me = await getSessionAccount();
    if (!me) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

    const { endpoint } = await req.json();
    if (!endpoint) return NextResponse.json({ error: "endpoint مطلوب" }, { status: 400 });
    const db = getServiceSupabase();
    await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
