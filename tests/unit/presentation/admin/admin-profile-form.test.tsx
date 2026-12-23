// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { changeAdminPasswordInputSchema } from "@/application/dtos/admin-profile";
import { AdminProfileForm } from "@/presentation/components/admin/auth/admin-profile-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const studio = {
  name: "Estúdio", email: "oi@example.com", whatsapp: "5511912345678", location: "", instagramHandle: "",
};

function renderProfile() {
  const container = document.createElement("div");
  const root = createRoot(container);
  return {
    container,
    render: () => act(async () => root.render(<AdminProfileForm studio={studio} />)),
    unmount: () => act(async () => root.unmount()),
  };
}

it("exige oito caracteres com número, letra e símbolo e valida a confirmação", () => {
  const parsePassword = (newPassword: string, confirmNewPassword = newPassword) =>
    changeAdminPasswordInputSchema.safeParse({ currentPassword: "senha atual", newPassword, confirmNewPassword });

  expect(parsePassword("Abc1234!").success).toBe(true);
  for (const invalid of ["Abc123!", "1234567!", "Abcdefg!", "Abc1234 "]) {
    expect(parsePassword(invalid).success).toBe(false);
  }
  expect(parsePassword("Abc1234!", "Abc1235!").success).toBe(false);
  expect(parsePassword("Abc1234!", "").success).toBe(false);
});

it("formata o WhatsApp cadastrado e digitado e oferece um campo de confirmação de senha", async () => {
  const { container, render, unmount } = renderProfile();
  try {
    await render();
    const whatsapp = container.querySelector<HTMLInputElement>('input[name="studioWhatsApp"]')!;
    expect(whatsapp.value).toBe("+55 (11) 91234-5678");
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setValue?.call(whatsapp, "552133334444");
      whatsapp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(whatsapp.value).toBe("+55 (21) 3333-4444");
    const confirmation = container.querySelector<HTMLInputElement>('input[name="confirmNewPassword"]')!;
    const newPassword = container.querySelector<HTMLInputElement>('input[name="newPassword"]')!;
    const toggle = container.querySelector<HTMLButtonElement>('button[aria-controls="confirmNewPassword"]')!;
    expect(confirmation.type).toBe("password");
    await act(async () => toggle.click());
    expect(confirmation.type).toBe("text");
    expect(newPassword.type).toBe("password");
  } finally {
    await unmount();
  }
});

it("usa um único botão para salvar só o contato ou também trocar a senha", async () => {
  const { container, render, unmount } = renderProfile();
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ message: "Senha atual incorreta." }, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  try {
    await render();
    expect(container.querySelectorAll("form")).toHaveLength(1);
    expect(container.querySelectorAll('button[type="submit"]')).toHaveLength(1);
    const form = container.querySelector("form")!;
    const submit = () => act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    const input = (name: string) => form.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

    input("studioEmail").value = "novo@example.com";
    await submit();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/site-content", expect.objectContaining({
      body: JSON.stringify({ studioName: "Estúdio", studioEmail: "novo@example.com", studioWhatsApp: "+55 (11) 91234-5678" }),
    }));

    input("studioName").value = "Novo estúdio";
    input("currentPassword").value = "senha atual";
    input("newPassword").value = "Abc1234!";
    await submit();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    input("confirmNewPassword").value = "Abc1234!";
    await submit();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
      "/api/admin/site-content", "/api/admin/site-content", "/api/admin/profile/password",
    ]);
    expect(container.textContent).toContain("Contato atualizado. Senha atual incorreta.");

    await submit();
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/profile/password", expect.objectContaining({
      body: JSON.stringify({ currentPassword: "senha atual", newPassword: "Abc1234!", confirmNewPassword: "Abc1234!" }),
    }));
  } finally {
    await unmount();
    vi.unstubAllGlobals();
  }
});
