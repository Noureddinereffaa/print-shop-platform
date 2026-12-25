import { NextResponse } from "next/server";
import { sendWebPushToUsers } from "@/lib/pushServer";
import { getSessionAccount } from "@/lib/authServer";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    // حماية: جلسة صالحة إلزامية + إما أدمن أو إشعارات لنفسه فقط
    const me = await getSessionAccount();
    if (!me) {
      return NextResponse.json({ error: "غير مصرح — يرجى تسجيل الدخول" }, { status: 401 });
    }

    const { userId, userIds, title, body, link, tag, insertNotification } = await req.json();
    const targets: string[] = Array.isArray(userIds) ? userIds : userId ? [userId] : [];
    if (targets.length === 0 || !title || !body) {
      return NextResponse.json({ error: "userId و title و body مطلوبة" }, { status: 400 });
    }

    const isPrivileged = me.group_type === "admin" || Boolean(me.permissions?.view_admin);
    if (!isPrivileged) {
      // غير الأدمن: إشعارات لنفسه فقط (عبر المستخدم المرتبط بحسابه)
      const self = me.linked_user_id ?? me.id;
      if (targets.some((t) => t !== self)) {
        return NextResponse.json({ error: "غير مصرح — يمكنك الإشعار لحسابك فقط" }, { status: 403 });
      }
    }

    const res = await sendWebPushToUsers({
      userIds: targets,
      title,
      body,
      link,
      tag,
      insertNotification: insertNotification ?? true,
    });
    return NextResponse.json(res);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
