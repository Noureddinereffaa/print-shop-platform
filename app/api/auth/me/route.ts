import { NextResponse } from "next/server";
import { getCurrentSessionAccount } from "@/lib/authServer";

export const dynamic = "force-dynamic";

export async function GET() {
  const account = await getCurrentSessionAccount();
  if (!account) {
    return NextResponse.json({ account: null }, { status: 401 });
  }
  return NextResponse.json({ account });
}
