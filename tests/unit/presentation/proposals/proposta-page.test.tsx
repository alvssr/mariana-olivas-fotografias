import { renderToReadableStream } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PropostaIndexPage from "@/app/proposta/page";
import LegacyPropostaPage from "@/app/proposta/[id]/page";

const { redirectMock } = vi.hoisted(() => ({ redirectMock: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect: redirectMock }));

vi.mock("@/presentation/components/ui/header", () => ({ Header: () => null }));
vi.mock("@/presentation/components/ui/footer", () => ({ Footer: () => null }));
vi.mock("@/presentation/components/proposals/proposal-lookup", () => ({
  ProposalLookup: () => <form aria-label="Consultar proposta" />,
}));
vi.mock("@/presentation/components/proposals/proposal-view", () => ({
  ProposalView: ({ proposalId }: { proposalId: string }) => <article data-proposal={proposalId} />,
}));

async function renderPage(codigo?: string) {
  const stream = await renderToReadableStream(
    <PropostaIndexPage searchParams={Promise.resolve({ codigo })} />,
  );
  await stream.allReady;
  return new Response(stream).text();
}

describe("rota unificada /proposta", () => {
  it("apresenta consulta por código e solicitação de proposta", async () => {
    const html = await renderPage();
    expect(html).toContain('aria-label="Consultar proposta"');
    expect(html).toContain('href="/orcamento"');
    expect(html).toContain("Solicitar proposta");
  });

  it("abre a proposta a partir do código fornecido na rota unificada", async () => {
    const html = await renderPage("proposal_abc-123");
    expect(html).toContain('data-proposal="proposal_abc-123"');
    expect(html).not.toContain('aria-label="Consultar proposta"');
  });

  it("redireciona links legados para /proposta com o código", async () => {
    redirectMock.mockReset();
    const stream = await renderToReadableStream(
      <LegacyPropostaPage params={Promise.resolve({ id: "proposta A&B" })} />,
    );
    await stream.allReady;

    expect(redirectMock).toHaveBeenCalledExactlyOnceWith(
      "/proposta?codigo=proposta%20A%26B",
    );
  });
});
