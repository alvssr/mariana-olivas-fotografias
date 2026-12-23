// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ProposalContract } from "@/application/use-cases/proposals/proposal-contract.use-case";
import { ProposalContractEditor } from "@/presentation/components/admin/crm/proposal-contract-editor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const contract: ProposalContract = {
  proposalId: "proposal-1", protocol: "quote-1", publicCode: "PROP-123",
  clientName: "Ana Souza", clientPhone: "+5511912345678", eventType: "Casamento",
  eventDate: "2026-09-12T12:00:00.000Z", eventTime: "13:30", location: "São Paulo",
  packageTitle: "Pacote Casamento", packageItems: ["1 × Cobertura"], scopeNotes: "",
  totalCents: 500000, depositCents: 150000, balanceCents: 350000,
  paymentTerms: "Saldo em duas parcelas", paymentCondition: "Pix", deadlineDays: 0,
  albumTitle: "Álbum da Ana", clauses: "Cláusulas padrão.",
  excludedScope: undefined, previewBusinessDays: undefined, finalDeliveryBusinessDays: 15, balanceTerms: undefined,
};

it("prints saved clauses and shares a contextual WhatsApp message", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ clauses: "Cláusula salva." }));
  vi.stubGlobal("fetch", fetchMock);
  const button = (label: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === label)!;

  try {
    await act(async () => root.render(<ProposalContractEditor contract={contract} />));
    const article = container.querySelector("article")!;
    const printableClauses = article.querySelector("section")!;
    expect(article.textContent).toContain("12/09/2026 às 13:30");
    expect(article.textContent).toContain("Álbum da Ana");
    expect(article.textContent).toContain("Saldo em duas parcelas");
    expect(printableClauses.textContent).toContain("Cláusulas padrão.");
    expect(printableClauses.textContent).toContain("Assinatura do(a) contratante: Ana Souza");
    expect(article.querySelector("form")?.classList.contains("print:hidden")).toBe(true);
    const whatsapp = new URL(article.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')!.href);
    expect(whatsapp.pathname).toBe("/5511912345678");
    expect(whatsapp.searchParams.get("text")).toContain("contrato da proposta PROP-123");

    const field = article.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, "Cláusula salva.");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(button("Gerar / Baixar PDF").disabled).toBe(true);
    expect(printableClauses.textContent).toContain("Cláusulas padrão.");

    await act(async () => button("Salvar cláusulas").click());
    expect(field.value).toBe("Cláusula salva.");
    expect(button("Gerar / Baixar PDF").disabled).toBe(true);
    await act(async () => button("Salvar cláusulas").click());
    expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/proposals/proposal-1/contract", expect.objectContaining({
      method: "PUT", body: JSON.stringify({ clauses: "Cláusula salva." }),
    }));
    expect(printableClauses.textContent).toContain("Cláusula salva.");
    await act(async () => button("Gerar / Baixar PDF").click());
    expect(print).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    print.mockRestore();
    vi.unstubAllGlobals();
  }
});
