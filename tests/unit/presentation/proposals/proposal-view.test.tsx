// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { toGetProposalOutput } from "@/application/use-cases/proposals/proposal-mappers";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { ProposalView } from "@/presentation/components/proposals/proposal-view";
import { aProposal, PROPOSAL_PIN } from "../../../support/in-memory";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("volta à proposta expirada e oculta ações quando a recusa recebe 410", async () => {
  const proposal = aProposal({ status: ProposalStatus.SENT });
  const validView = toGetProposalOutput(proposal, null, new Date(proposal.expiresAt.getTime() - 1));
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (url === `/api/proposals/${proposal.id}`) {
      const pin = new Headers(init.headers).get("x-proposal-pin");
      return pin === PROPOSAL_PIN ? Response.json(validView) : new Response(null, { status: 403 });
    }
    if (url === "/api/proposals/decline") return new Response(null, { status: 410 });
    throw new Error(`Requisição inesperada: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const findButton = (label: string) =>
    Array.from(container.querySelectorAll("button")).find((button) => button.textContent === label);

  try {
    await act(async () => root.render(<ProposalView proposalId={proposal.id} />));
    const input = container.querySelector<HTMLInputElement>('input[name="proposalPin"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, PROPOSAL_PIN);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => input.form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    await act(async () => findButton("Recusar proposta")!.click());
    await act(async () => findButton("Confirmar recusa")!.click());

    expect(fetchMock).toHaveBeenLastCalledWith("/api/proposals/decline", expect.objectContaining({
      body: JSON.stringify({ proposalId: proposal.id }),
    }));
    expect(container.textContent).toContain("Proposta expirada");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(findButton("Recusar proposta")).toBeUndefined();
    expect(findButton("Enviar contraproposta")).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
