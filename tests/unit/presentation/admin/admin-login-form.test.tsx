// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminLoginForm } from "@/presentation/components/admin/auth/admin-login-form";
import { redirectToAdmin } from "@/presentation/components/admin/auth/admin-login-client";

vi.mock("@/presentation/components/admin/auth/admin-login-client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/presentation/components/admin/auth/admin-login-client")>();
  return { ...actual, redirectToAdmin: vi.fn() };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const redirectToAdminMock = vi.mocked(redirectToAdmin);

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function jsonResponse(ok: boolean, payload: unknown): Response {
  return {
    ok,
    json: async () => payload,
  } as Response;
}

describe("AdminLoginForm", () => {
  let container: HTMLDivElement;
  let root: Root;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<AdminLoginForm />);
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  async function fillAndSubmit() {
    const email = container.querySelector<HTMLInputElement>('input[name="email"]');
    const password = container.querySelector<HTMLInputElement>('input[name="password"]');
    const form = container.querySelector<HTMLFormElement>("form");
    expect(email).not.toBeNull();
    expect(password).not.toBeNull();
    expect(form).not.toBeNull();

    await act(async () => {
      setInputValue(email!, "admin@example.com");
      setInputValue(password!, "secret");
    });
    await act(async () => {
      form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it("após 200 faz navegação completa para /admin", async () => {
    fetchMock.mockResolvedValue(jsonResponse(true, { ok: true }));

    await fillAndSubmit();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(redirectToAdminMock).toHaveBeenCalledTimes(1);
  });

  it("exibe erro e libera o botão para nova tentativa após falha", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(false, { message: "Credenciais inválidas." }),
    );

    await fillAndSubmit();

    const button = container.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(container.textContent).toContain("Credenciais inválidas.");
    expect(button?.disabled).toBe(false);
    expect(button?.getAttribute("aria-busy")).toBeNull();
    expect(redirectToAdminMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(jsonResponse(true, { ok: true }));
    await fillAndSubmit();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(redirectToAdminMock).toHaveBeenCalledTimes(1);
  });
});
