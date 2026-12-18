import { isValidElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import PropostaIndexPage from "@/app/proposta/page";
import LegacyPropostaPage from "@/app/proposta/[id]/page";
import { ProposalLookup } from "@/presentation/components/proposals/proposal-lookup";
import { ProposalView } from "@/presentation/components/proposals/proposal-view";
import { ButtonLink } from "@/presentation/components/ui/button";

const { redirectMock } = vi.hoisted(() => ({ redirectMock: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: redirectMock }));

function collectElements(node: unknown, elements: ReactElement[] = []): ReactElement[] {
  if (!isValidElement(node)) return elements;
  elements.push(node);
  const children = (node.props as { children?: unknown }).children;
  if (Array.isArray(children)) {
    for (const child of children) collectElements(child, elements);
  } else {
    collectElements(children, elements);
  }
  return elements;
}

describe("rota unificada /proposta", () => {
  it("apresenta consulta por código e solicitação de proposta", async () => {
    const page = await PropostaIndexPage({ searchParams: Promise.resolve({}) });
    const elements = collectElements(page);
    const requestLink = elements.find((element) => element.type === ButtonLink);

    expect(elements.some((element) => element.type === ProposalLookup)).toBe(true);
    expect(requestLink?.props).toMatchObject({
      href: "/orcamento",
      children: "Solicitar proposta",
    });
  });

  it("abre a proposta a partir do código fornecido na rota unificada", async () => {
    const page = await PropostaIndexPage({
      searchParams: Promise.resolve({ codigo: "proposal_abc-123" }),
    });
    const elements = collectElements(page);
    const proposal = elements.find((element) => element.type === ProposalView);

    expect(proposal?.props).toMatchObject({ proposalId: "proposal_abc-123" });
    expect(elements.some((element) => element.type === ProposalLookup)).toBe(false);
  });

  it("redireciona links legados para /proposta com o código", async () => {
    redirectMock.mockReset();
    await LegacyPropostaPage({ params: Promise.resolve({ id: "proposal_abc-123" }) });

    expect(redirectMock).toHaveBeenCalledExactlyOnceWith(
      "/proposta?codigo=proposal_abc-123",
    );
  });
});
