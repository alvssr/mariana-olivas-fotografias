// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GetProposalOutput } from "@/application/dtos/proposals";
import { toGetProposalOutput } from "@/application/use-cases/proposals/proposal-mappers";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { ProposalLookup } from "@/presentation/components/proposals/proposal-lookup";
import { aProposal, aQuoteRequest, FIXED_NOW, PROPOSAL_PIN } from "../../../support/in-memory";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const proposalView = toGetProposalOutput(
  aProposal({ status: ProposalStatus.SENT, sentAt: FIXED_NOW }),
  aQuoteRequest(),
  FIXED_NOW,
);

describe("consulta de proposta em /proposta", () => {
  let container: HTMLDivElement;
  let root: Root;
  let onUnlocked: (proposal: GetProposalOutput, pin: string) => void;

  beforeEach(async () => {
    onUnlocked = vi.fn<(proposal: GetProposalOutput, pin: string) => void>();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<ProposalLookup onUnlocked={onUnlocked} />);
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  async function submit(code: string, pin: string) {
    const codeInput = container.querySelector<HTMLInputElement>('input[name="proposalCode"]')!;
    const pinInput = container.querySelector<HTMLInputElement>('input[name="proposalPin"]')!;
    const form = container.querySelector<HTMLFormElement>("form")!;
    await act(async () => {
      setInputValue(codeInput, code);
      setInputValue(pinInput, pin);
    });
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
  }

  it("pré-preenche o código vindo da URL sem exigir PIN no campo", async () => {
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await act(async () => {
      root.render(<ProposalLookup initialCode="proposal_abc-123" />);
    });
    const codeInput = container.querySelector<HTMLInputElement>('input[name="proposalCode"]')!;
    const pinInput = container.querySelector<HTMLInputElement>('input[name="proposalPin"]')!;
    expect(codeInput.value).toBe("proposal_abc-123");
    expect(pinInput.required).toBe(false);
  });

  it("envia código e PIN juntos e abre a proposta sem tela intermediária", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => Response.json(proposalView),
    );
    vi.stubGlobal("fetch", fetchMock);

    await submit("  proposal_abc-123  ", ` ${PROPOSAL_PIN.toLowerCase()} `);

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/proposals/proposal_abc-123");
    expect(new Headers(init.headers).get("x-proposal-pin")).toBe(PROPOSAL_PIN);
    expect(onUnlocked).toHaveBeenCalledExactlyOnceWith(proposalView, PROPOSAL_PIN);
  });

  it("permite consultar sem PIN uma proposta legada que não exige PIN", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => Response.json(proposalView),
    );
    vi.stubGlobal("fetch", fetchMock);

    await submit("PROP-ABC123", "");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/proposals/PROP-ABC123");
    expect(init.headers).toBeUndefined();
    expect(onUnlocked).toHaveBeenCalledExactlyOnceWith(proposalView, "");
  });

  it("não aceita link direto como código de entrada", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
    vi.stubGlobal("fetch", fetchMock);

    await submit("https://studio.example/proposta/proposal-123", "");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onUnlocked).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Código inválido");
  });

  it("valida o formato do PIN antes de consultar", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
    vi.stubGlobal("fetch", fetchMock);

    await submit("proposal_abc-123", "123");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain("PIN inválido");
  });

  it("exibe erro claro para PIN incorreto sem vazar a mensagem interna", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
        async () => Response.json({ message: "detalhe interno do servidor" }, { status: 403 }),
      ),
    );

    await submit("proposal_abc-123", "Z9Z9Z9");

    expect(onUnlocked).not.toHaveBeenCalled();
    expect(container.textContent).toContain("PIN inválido. Confira os 6 caracteres");
    expect(container.textContent).not.toContain("detalhe interno");
  });

  it("pede o PIN quando a proposta exige acesso e ele não foi informado", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
        async () => new Response(null, { status: 403 }),
      ),
    );

    await submit("proposal_abc-123", "");

    expect(onUnlocked).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Esta proposta exige PIN de acesso");
  });

  it("informa proposta não encontrada sem expor detalhes internos", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
        async () => Response.json({ message: "missing:proposal_abc-123" }, { status: 404 }),
      ),
    );

    await submit("proposal_abc-123", PROPOSAL_PIN);

    expect(onUnlocked).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Proposta não encontrada");
    expect(container.textContent).not.toContain("missing:proposal_abc-123");
  });
});
