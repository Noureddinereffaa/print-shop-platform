import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/authServer";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const isHttps = req.headers.get("x-forwarded-proto") === "https" || req.url.startsWith("https://");
  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 0,
  });
  return res;
}
