import { NextResponse } from "next/server";
import { ChangeAdminPasswordUseCase } from "@/application/use-cases/admin/change-admin-password.use-case";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";
import { route } from "@/presentation/http/http-utils";
import { readJson } from "@/presentation/http/responses";

/** Exige sessão ativa e a senha atual; encerra a sessão no navegador após a troca. */
export const PATCH = route(async (deps, request) => {
  await new ChangeAdminPasswordUseCase(deps).execute(await readJson(request));
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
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
}, true);
