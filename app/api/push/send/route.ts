import { NextResponse } from "next/server";
import { sendWebPushToUsers } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { userId, userIds, title, body, link, tag, insertNotification } = await req.json();
    const targets: string[] = Array.isArray(userIds) ? userIds : userId ? [userId] : [];
    if (targets.length === 0 || !title || !body) {
      return NextResponse.json({ error: "userId و title و body مطلوبة" }, { status: 400 });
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
