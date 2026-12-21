import { NextResponse } from "next/server";
import { getContainer } from "@/infrastructure/composition/container";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";
import { adminCredential } from "@/presentation/http/http-utils";

/**
 * Encerra a sessão administrativa: revoga o `sid` no servidor antes de
 * limpar o cookie (complete mediation no logout).
 */
export async function POST(request: Request) {
  const credential = adminCredential(request);
  if (credential) {
    await getContainer().adminAuth.revokeSession(credential);
  }
  const response = NextResponse.json({ ok: true });
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
