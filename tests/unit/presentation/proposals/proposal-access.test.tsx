// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toGetProposalOutput } from "@/application/use-cases/proposals/proposal-mappers";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { ProposalAccess } from "@/presentation/components/proposals/proposal-access";
import { aProposal, aQuoteRequest, FIXED_NOW, PROPOSAL_PIN } from "../../../support/in-memory";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const proposalView = toGetProposalOutput(
  aProposal({ status: ProposalStatus.SENT, sentAt: FIXED_NOW }),
  aQuoteRequest(),
  FIXED_NOW,
);

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("acesso à proposta em /proposta", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<ProposalAccess initialCode="proposal_abc-123" />);
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  it("abre a proposta diretamente com código pré-preenchido e PIN, sem nova tela de PIN", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => Response.json(proposalView),
    );
    vi.stubGlobal("fetch", fetchMock);

    const codeInput = container.querySelector<HTMLInputElement>('input[name="proposalCode"]')!;
    const pinInput = container.querySelector<HTMLInputElement>('input[name="proposalPin"]')!;
    expect(codeInput.value).toBe("proposal_abc-123");

    await act(async () => {
      setInputValue(pinInput, PROPOSAL_PIN);
    });
    await act(async () => {
      container
        .querySelector<HTMLFormElement>("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(container.textContent).toContain(proposalView.title);
    expect(container.textContent).not.toContain("Acompanhar proposta existente");
    expect(container.textContent).not.toContain("PIN da proposta");
  });
});
