import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getContainer } from "@/infrastructure/composition/container";
import { ADMIN_SESSION_COOKIE } from "./admin-session";

const ADMIN_LOGIN_PATH = "/admin/login";
const BEARER_PREFIX = "Bearer ";

/**
 * Exige um JWT administrativo válido, verificado no servidor, para renderizar
 * páginas do painel. Cookie ausente ou token inválido redireciona ao login.
 */
export async function requireAdminSession(): Promise<void> {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  // A presença do cookie não basta: o token é verificado antes de renderizar.
  const authorized = token
    ? await getContainer().adminAuth.isAuthorized(`${BEARER_PREFIX}${token}`)
    : false;
  if (!authorized) redirect(ADMIN_LOGIN_PATH);
}
