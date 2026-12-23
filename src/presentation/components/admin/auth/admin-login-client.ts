export const ADMIN_LOGIN_TIMEOUT_MS = 15_000;

export type AdminLoginResult =
  | { ok: true }
  | { ok: false; message: string };

export interface AdminLoginCredentials {
  email: string;
  password: string;
}

export interface AdminLoginDeps {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function requestAdminLogin(
  credentials: AdminLoginCredentials,
  deps: AdminLoginDeps = {},
): Promise<AdminLoginResult> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    deps.timeoutMs ?? ADMIN_LOGIN_TIMEOUT_MS,
  );

  try {
    const response = await fetchImpl("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
      body: JSON.stringify({
        email: credentials.email.trim(),
        password: credentials.password,
      }),
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        message?: string;
      } | null;
      return {
        ok: false,
        message: payload?.message ?? "Não foi possível autenticar.",
      };
    }

    await response.json().catch(() => null);
    return { ok: true };
  } catch {
    return { ok: false, message: "Falha de conexão. Tente novamente." };
  } finally {
    clearTimeout(timeoutId);
  }
}

export function redirectToAdmin(): void {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload garante o envio do cookie recém-definido
  window.location.assign("/admin");
}
