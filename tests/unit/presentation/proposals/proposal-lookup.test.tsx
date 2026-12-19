// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProposalLookup } from "@/presentation/components/proposals/proposal-lookup";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("consulta de proposta em /proposta", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    push.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<ProposalLookup />);
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("aceita o código alfanumérico e consulta a proposta na rota unificada", async () => {
    const input = container.querySelector<HTMLInputElement>('input[name="proposalCode"]')!;
    const form = container.querySelector<HTMLFormElement>("form")!;

    await act(async () => {
      setInputValue(input, "  proposal_abc-123  ");
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(push).toHaveBeenCalledExactlyOnceWith("/proposta?codigo=proposal_abc-123");
    expect(container.textContent).toContain("Acompanhar proposta existente");
  });

  it("não aceita link direto como código de entrada", async () => {
    const input = container.querySelector<HTMLInputElement>('input[name="proposalCode"]')!;
    const form = container.querySelector<HTMLFormElement>("form")!;

    await act(async () => {
      setInputValue(input, "https://studio.example/proposta/proposal-123");
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(push).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Código inválido");
  });
});
