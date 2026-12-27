import { NextResponse } from "next/server";
import { sendWebPushToUsers } from "@/lib/pushServer";
import { getSessionAccount } from "@/lib/authServer";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  try {
    const me = await getSessionAccount();
    if (!me) {
      return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
    }

    const { userId, userIds, title, body, link, tag, insertNotification } = await req.json();
    const rawTargets: string[] = Array.isArray(userIds) ? userIds : userId ? [userId] : [];
    const targets = rawTargets.filter((t) => typeof t === "string" && UUID_RE.test(t)).slice(0, 20);
    if (targets.length === 0 || typeof title !== "string" || !title.trim() || typeof body !== "string" || !body.trim()) {
      return NextResponse.json({ error: "userId و title و body مطلوبة" }, { status: 400 });
    }

    const res = await sendWebPushToUsers({
      userIds: targets,
      title: title.trim().slice(0, 140),
      body: body.trim().slice(0, 400),
      link: typeof link === "string" && link.startsWith("/") ? link : "/impression",
      tag: typeof tag === "string" ? tag.slice(0, 80) : undefined,
      insertNotification: insertNotification ?? true,
    });
    return NextResponse.json(res);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
