import { describe, expect, it, vi } from "vitest";
import {
  ADMIN_LOGIN_TIMEOUT_MS,
  requestAdminLogin,
} from "@/presentation/components/admin/auth/admin-login-client";

describe("login administrativo (cliente)", () => {
  it("envia credenciais por POST sem cache e aguarda o 200", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response);

    await expect(
      requestAdminLogin(
        { email: "  admin@example.com ", password: "secret" },
        { fetchImpl: fetchImpl as unknown as typeof fetch },
      ),
    ).resolves.toEqual({ ok: true });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/admin/login",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@example.com",
          password: "secret",
        }),
      }),
    );
  });

  it("propaga a mensagem de erro do servidor em resposta não-OK", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: "Credenciais inválidas." }),
    } as Response);

    await expect(
      requestAdminLogin(
        { email: "admin@example.com", password: "wrong" },
        { fetchImpl: fetchImpl as unknown as typeof fetch },
      ),
    ).resolves.toEqual({ ok: false, message: "Credenciais inválidas." });
  });

  it("aborta e retorna erro de conexão quando o login excede o timeout", async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          }),
      );

      const pending = requestAdminLogin(
        { email: "admin@example.com", password: "secret" },
        { fetchImpl: fetchImpl as unknown as typeof fetch },
      );
      await vi.advanceTimersByTimeAsync(ADMIN_LOGIN_TIMEOUT_MS);

      await expect(pending).resolves.toEqual({
        ok: false,
        message: "Falha de conexão. Tente novamente.",
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
