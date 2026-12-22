// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { changeAdminPasswordInputSchema } from "@/application/dtos/admin-profile";
import { AdminProfileForm } from "@/presentation/components/admin/admin-profile-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AdminProfileForm studio={{
      name: "Estúdio", email: "oi@example.com", whatsapp: "5511912345678", location: "", instagramHandle: "",
    }} />));
    const whatsapp = container.querySelector<HTMLInputElement>('input[name="studioWhatsApp"]')!;
    expect(whatsapp.value).toBe("+55 (11) 91234-5678");
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setValue?.call(whatsapp, "552133334444");
      whatsapp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(whatsapp.value).toBe("+55 (21) 3333-4444");
    expect(container.querySelector('input[name="confirmNewPassword"][type="password"][required]')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});
