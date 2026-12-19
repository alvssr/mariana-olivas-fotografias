import { describe, expect, it, vi } from "vitest";
import { ProposalItem } from "@/domain/entities/proposal";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import {
  BusinessRuleError,
  InvalidStateTransitionError,
  ValidationError,
} from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";
import { NotFoundError } from "@/application/errors/application-error";
import { CreateProposalUseCase } from "@/application/use-cases/proposals/create-proposal.use-case";
import { AcceptProposalAndCreateDepositUseCase } from "@/application/use-cases/proposals/accept-proposal-and-create-deposit.use-case";
import { GetProposalUseCase } from "@/application/use-cases/proposals/get-proposal.use-case";
import { UpdateProposalUseCase } from "@/application/use-cases/proposals/update-proposal.use-case";
import { CounterProposalUseCase } from "@/application/use-cases/proposals/counter-proposal.use-case";
import { ListAdminProposalsUseCase } from "@/application/use-cases/proposals/list-admin-proposals.use-case";
import { computeCrmMetrics } from "@/application/use-cases/proposals/crm-metrics";
import {
  aProposal,
  aQuoteRequest,
  createHarness,
  PROPOSAL_PIN,
} from "../../../support/in-memory";

describe("CreateProposalUseCase", () => {
  it("cria proposta e vincula à solicitação", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    const useCase = new CreateProposalUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
      idFactory: () => "proposal-1",
      now: harness.now,
    });

    const output = await useCase.execute({
      quoteRequestId: "quote-1",
      title: "Proposta Casamento",
      totalCents: 500000,
      depositCents: 150000,
      expiresAt: "2026-06-01T12:00:00.000Z",
    });

    expect(output.id).toBe("proposal-1");
    expect(output.status).toBe(ProposalStatus.DRAFT);
    expect(output.totalCents).toBe(500000);
    expect(
      harness.repositories.quoteRequests.all()[0]!.linkedProposalId,
    ).toBe("proposal-1");
    expect(harness.repositories.proposals.all()).toHaveLength(1);
  });

  it("lança NotFound quando a solicitação não existe", async () => {
    const harness = createHarness();
    const useCase = new CreateProposalUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
    });

    await expect(
      useCase.execute({
        quoteRequestId: "inexistente",
        title: "Proposta",
        totalCents: 1000,
        depositCents: 0,
        expiresAt: "2026-06-01T12:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("impede vincular duas propostas à mesma solicitação", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(
      aQuoteRequest({ linkedProposalId: "proposal-1" }),
    );
    harness.repositories.proposals.seed(aProposal());
    const useCase = new CreateProposalUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
      now: harness.now,
    });

    await expect(
      useCase.execute({
        quoteRequestId: "quote-1",
        title: "Segunda proposta",
        totalCents: 1000,
        depositCents: 0,
        expiresAt: "2026-06-01T12:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });
});

describe("GetProposalUseCase", () => {
  it("retorna dados contratuais e contexto do evento sem contatos", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    harness.repositories.proposals.seed(
      aProposal({ status: ProposalStatus.SENT, sentAt: harness.now() }),
    );
    const useCase = new GetProposalUseCase(harness);

    const output = await useCase.execute({ id: "proposal-1" }, { pin: PROPOSAL_PIN });

    expect(output).toMatchObject({
      id: "proposal-1",
      title: "Proposta Casamento",
      status: ProposalStatus.SENT,
      totalCents: 500000,
      depositCents: 150000,
      event: { type: "Casamento", location: "São Paulo" },
    });
    expect(JSON.stringify(output)).not.toContain("ana@example.com");
    expect(JSON.stringify(output)).not.toContain("11912345678");
  });

  it("lança NotFound quando a proposta não existe", async () => {
    const harness = createHarness();
    const useCase = new GetProposalUseCase(harness);

    await expect(useCase.execute({ id: "inexistente" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("AcceptProposalAndCreateDepositUseCase", () => {
  it("aceita proposta e cria pedido/transação de sinal", async () => {
    const harness = createHarness();
    harness.repositories.proposals.seed(
      aProposal({ status: ProposalStatus.SENT, sentAt: new Date("2026-04-01T12:00:00.000Z") }),
    );
    harness.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
    const useCase = new AcceptProposalAndCreateDepositUseCase(harness);

    const output = await useCase.execute({
      proposalId: "proposal-1",
      paymentMethod: "PIX",
      idempotencyKey: "deposit-key-0001",
      customerEmail: "ana@example.com",
    }, PROPOSAL_PIN);

    expect(output.proposalStatus).toBe(ProposalStatus.ACCEPTED);
    expect(harness.repositories.quoteRequests.all()[0]?.status).toBe(QuoteRequestStatus.WON);
    expect(output.amountCents).toBe(150000);
    expect(output.duplicate).toBe(false);
    expect(harness.repositories.orders.all()).toHaveLength(1);
    expect(harness.repositories.transactions.all()).toHaveLength(1);
    expect(harness.payments.charges).toHaveLength(1);
  });

  it("é idempotente para a mesma chave", async () => {
    const harness = createHarness();
    harness.repositories.proposals.seed(
      aProposal({ status: ProposalStatus.SENT, sentAt: new Date("2026-04-01T12:00:00.000Z") }),
    );
    harness.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
    const useCase = new AcceptProposalAndCreateDepositUseCase(harness);
    const input = {
      proposalId: "proposal-1",
      paymentMethod: "PIX" as const,
      idempotencyKey: "deposit-key-0001",
    };

    const first = await useCase.execute(input, PROPOSAL_PIN);
    await expect(useCase.execute(input)).rejects.toMatchObject({ code: "ACCESS_DENIED" });
    const second = await useCase.execute(input, PROPOSAL_PIN);

    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(harness.repositories.orders.all()).toHaveLength(1);
    expect(harness.payments.charges).toHaveLength(1);
  });

  it("rejeita proposta já aceita em nova chave", async () => {
    const harness = createHarness();
    harness.repositories.proposals.seed(
      aProposal({ status: ProposalStatus.SENT, sentAt: new Date("2026-04-01T12:00:00.000Z") }),
    );
    harness.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
    const useCase = new AcceptProposalAndCreateDepositUseCase(harness);
    await useCase.execute({
      proposalId: "proposal-1",
      paymentMethod: "PIX",
      idempotencyKey: "deposit-key-0001",
    }, PROPOSAL_PIN);

    await expect(
      useCase.execute({
        proposalId: "proposal-1",
        paymentMethod: "PIX",
        idempotencyKey: "deposit-key-0002",
      }, PROPOSAL_PIN),
    ).rejects.toBeInstanceOf(InvalidStateTransitionError);
  });

  it("rejeita proposta sem sinal", async () => {
    const harness = createHarness();
    harness.repositories.proposals.seed(
      aProposal({
        status: ProposalStatus.SENT,
        sentAt: new Date("2026-04-01T12:00:00.000Z"),
        depositAmount: Money.zero(),
      }),
    );
    harness.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
    const useCase = new AcceptProposalAndCreateDepositUseCase(harness);

    await expect(
      useCase.execute({
        proposalId: "proposal-1",
        paymentMethod: "PIX",
        idempotencyKey: "deposit-key-0001",
      }, PROPOSAL_PIN),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });
});

describe("CreateProposalUseCase com plano comercial e código público", () => {
  const items = [
    { description: "Cobertura 8h", quantity: 2, unitPriceCents: 200000 },
    { description: "Álbum 30x30", quantity: 1, unitPriceCents: 100000 },
  ];

  it("calcula subtotal, desconto e total a partir dos itens", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    const useCase = new CreateProposalUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
      idFactory: () => "proposal-1",
      now: harness.now,
    });

    const output = await useCase.execute({
      quoteRequestId: "quote-1",
      title: "Proposta Casamento",
      items,
      discountCents: 50000,
      depositCents: 150000,
      paymentTerms: "50% no aceite",
      deadlineDays: 30,
      expiresAt: "2026-06-01T12:00:00.000Z",
    });

    expect(output).toMatchObject({
      subtotalCents: 500000,
      discountCents: 50000,
      totalCents: 450000,
      depositCents: 150000,
      paymentTerms: "50% no aceite",
      deadlineDays: 30,
    });
    expect(output.items).toHaveLength(2);
    expect(output.items[0]).toEqual({
      description: "Cobertura 8h",
      quantity: 2,
      unitPriceCents: 200000,
      subtotalCents: 400000,
    });
    expect(output.publicCode).toMatch(/^PROP-[A-Z0-9]{6}$/);
  });

  it("rejeita desconto acima do subtotal", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    const useCase = new CreateProposalUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
      now: harness.now,
    });

    await expect(
      useCase.execute({
        quoteRequestId: "quote-1",
        title: "Proposta Casamento",
        items,
        discountCents: 600000,
        depositCents: 0,
        expiresAt: "2026-06-01T12:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(harness.repositories.proposals.all()).toHaveLength(0);
  });

  it("regenera o código público quando houver colisão", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    harness.repositories.proposals.seed(
      aProposal({ id: "proposal-0", publicCode: "PROP-AAAAAA" }),
    );
    const sequence = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1];
    let cursor = 0;
    const spy = vi
      .spyOn(globalThis.crypto, "getRandomValues")
      .mockImplementation(((array: Uint8Array) => {
        const bytes = new Uint8Array(
          array.buffer,
          array.byteOffset,
          array.byteLength,
        );
        for (let index = 0; index < bytes.length; index += 1) {
          bytes[index] = sequence[cursor] ?? 0;
          cursor += 1;
        }
        return array;
      }) as typeof globalThis.crypto.getRandomValues);

    try {
      const useCase = new CreateProposalUseCase({
        unitOfWork: harness.unitOfWork,
        logger: harness.logger,
        idFactory: () => "proposal-1",
        now: harness.now,
      });
      const output = await useCase.execute({
        quoteRequestId: "quote-1",
        title: "Proposta Casamento",
        totalCents: 500000,
        depositCents: 0,
        expiresAt: "2026-06-01T12:00:00.000Z",
      });

      expect(output.publicCode).toBe("PROP-BBBBBB");
    } finally {
      spy.mockRestore();
    }
  });
});

describe("GetProposalUseCase por código público", () => {
  it("localiza a proposta pelo código compartilhado ignorando caixa", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    harness.repositories.proposals.seed(
      aProposal({
        status: ProposalStatus.SENT,
        sentAt: harness.now(),
        publicCode: "PROP-ABC123",
      }),
    );
    const useCase = new GetProposalUseCase(harness);

    const output = await useCase.execute({ id: "prop-abc123" }, { pin: PROPOSAL_PIN });

    expect(output).toMatchObject({
      id: "proposal-1",
      publicCode: "PROP-ABC123",
      subtotalCents: 0,
      discountCents: 0,
      paymentTerms: "",
      deadlineDays: 0,
      counterProposalMessage: null,
      counterProposedAt: null,
    });
    expect(output.items).toEqual([]);
  });
});

describe("CounterProposalUseCase", () => {
  it("registra contra-proposta pelo código público e sinaliza ao CRM", async () => {
    const harness = createHarness();
    harness.repositories.proposals.seed(
      aProposal({
        status: ProposalStatus.SENT,
        sentAt: new Date("2026-04-01T12:00:00.000Z"),
        publicCode: "PROP-ABC123",
      }),
    );
    const useCase = new CounterProposalUseCase(harness);

    harness.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
    const output = await useCase.execute({
      publicCode: "prop-abc123",
      message: "Podemos incluir o álbum impresso no pacote?",
    }, PROPOSAL_PIN);

    expect(output).toEqual({
      proposalId: "proposal-1",
      status: ProposalStatus.COUNTER_PROPOSAL,
      message: "Podemos incluir o álbum impresso no pacote?",
      counterProposedAt: harness.now().toISOString(),
    });
    expect(
      harness.repositories.proposals.all()[0]?.status,
    ).toBe(ProposalStatus.COUNTER_PROPOSAL);
    expect(harness.repositories.quoteRequests.all()[0]?.status).toBe(QuoteRequestStatus.IN_REVIEW);
  });

  it("rejeita mensagem curta e proposta inexistente", async () => {
    const harness = createHarness();
    const useCase = new CounterProposalUseCase(harness);

    await expect(
      useCase.execute({ publicCode: "PROP-ZZZ999", message: "curta" }),
    ).rejects.toThrow();
    await expect(
      useCase.execute({
        publicCode: "PROP-ZZZ999",
        message: "Mensagem detalhada de ajuste na proposta.",
      }, PROPOSAL_PIN),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("oculta rascunho mesmo com o PIN correto", async () => {
    const harness = createHarness();
    harness.repositories.proposals.seed(
      aProposal({ status: ProposalStatus.DRAFT, publicCode: "PROP-ABC123" }),
    );
    const useCase = new CounterProposalUseCase(harness);

    await expect(
      useCase.execute({
        publicCode: "PROP-ABC123",
        message: "Mensagem detalhada de ajuste na proposta.",
      }, PROPOSAL_PIN),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("UpdateProposalUseCase", () => {
  it("atualiza itens, desconto e prazo recalculando o total", async () => {
    const harness = createHarness();
    harness.repositories.proposals.seed(
      aProposal({
        status: ProposalStatus.SENT,
        sentAt: harness.now(),
        publicCode: "PROP-ABC123",
        items: [
          ProposalItem.create({
            description: "Cobertura 8h",
            quantity: 1,
            unitPrice: Money.fromCents(500000),
          }),
        ],
      }),
    );
    const useCase = new UpdateProposalUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
    });

    const output = await useCase.execute({
      proposalId: "proposal-1",
      title: "Proposta revisada",
      items: [
        { description: "Cobertura 8h", quantity: 2, unitPriceCents: 200000 },
      ],
      discountCents: 50000,
      depositCents: 100000,
      paymentTerms: "Entrada + entrega",
      deadlineDays: 20,
    });

    expect(output).toMatchObject({
      id: "proposal-1",
      publicCode: "PROP-ABC123",
      title: "Proposta revisada",
      subtotalCents: 400000,
      discountCents: 50000,
      totalCents: 350000,
      depositCents: 100000,
      paymentTerms: "Entrada + entrega",
      deadlineDays: 20,
    });
    expect(output.items[0]?.subtotalCents).toBe(400000);
  });

  it("rejeita proposta inexistente e total divergente dos itens", async () => {
    const harness = createHarness();
    const useCase = new UpdateProposalUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
    });

    await expect(
      useCase.execute({ proposalId: "inexistente", title: "Nova" }),
    ).rejects.toBeInstanceOf(NotFoundError);

    harness.repositories.proposals.seed(aProposal());
    await expect(
      useCase.execute({
        proposalId: "proposal-1",
        items: [
          { description: "Cobertura", quantity: 1, unitPriceCents: 100000 },
        ],
        totalCents: 500000,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("Métricas do CRM de propostas", () => {
  it("deriva pipeline, receita, ticket médio e conversão apenas das propostas", () => {
    const metrics = computeCrmMetrics([
      { status: ProposalStatus.DRAFT, totalCents: 100000, expiresAt: "2030-06-01T00:00:00Z" },
      { status: ProposalStatus.SENT, totalCents: 500000, expiresAt: "2030-06-01T00:00:00Z" },
      { status: ProposalStatus.VIEWED, totalCents: 200000, expiresAt: "2030-06-01T00:00:00Z" },
      { status: ProposalStatus.COUNTER_PROPOSAL, totalCents: 300000, expiresAt: "2030-06-01T00:00:00Z" },
      { status: ProposalStatus.ACCEPTED, totalCents: 400000, expiresAt: "2030-06-01T00:00:00Z" },
      { status: ProposalStatus.ACCEPTED, totalCents: 600000, expiresAt: "2030-06-01T00:00:00Z" },
      { status: ProposalStatus.DECLINED, totalCents: 700000, expiresAt: "2030-06-01T00:00:00Z" },
      { status: ProposalStatus.EXPIRED, totalCents: 800000, expiresAt: "2030-06-01T00:00:00Z" },
    ]);

    expect(metrics).toMatchObject({
      totalProposals: 8,
      openCount: 3,
      openValueCents: 1000000,
      acceptedCount: 2,
      closedRevenueCents: 1000000,
      averageTicketCents: 500000,
      conversionRatePct: 50,
    });
    expect(metrics.byStatus).toEqual([
      { status: ProposalStatus.DRAFT, count: 1, totalCents: 100000 },
      { status: ProposalStatus.SENT, count: 1, totalCents: 500000 },
      { status: ProposalStatus.VIEWED, count: 1, totalCents: 200000 },
      { status: ProposalStatus.COUNTER_PROPOSAL, count: 1, totalCents: 300000 },
      { status: ProposalStatus.ACCEPTED, count: 2, totalCents: 1000000 },
      { status: ProposalStatus.DECLINED, count: 1, totalCents: 700000 },
      { status: ProposalStatus.EXPIRED, count: 1, totalCents: 800000 },
      { status: ProposalStatus.CANCELLED, count: 0, totalCents: 0 },
    ]);
  });

  it("trata proposta em aberto com validade passada como expirada", () => {
    const metrics = computeCrmMetrics([
      { status: ProposalStatus.SENT, totalCents: 70000, expiresAt: "2026-05-01T00:00:00Z" },
      { status: ProposalStatus.SENT, totalCents: 40000, expiresAt: "2026-06-01T00:00:00Z" },
    ], new Date("2026-05-02T00:00:00Z"));
    expect(metrics).toMatchObject({ openCount: 1, openValueCents: 40000 });
    expect(metrics.byStatus).toContainEqual({ status: ProposalStatus.EXPIRED, count: 1, totalCents: 70000 });
  });

  it("zera métricas quando não há propostas", () => {
    expect(computeCrmMetrics([])).toMatchObject({
      totalProposals: 0,
      openCount: 0,
      openValueCents: 0,
      acceptedCount: 0,
      closedRevenueCents: 0,
      averageTicketCents: 0,
      conversionRatePct: 0,
    });
  });

  it("ListAdminProposalsUseCase lista propostas ordenadas e agrega métricas", async () => {
    const harness = createHarness();
    harness.repositories.proposals.seed(
      aProposal({
        id: "proposal-old",
        status: ProposalStatus.ACCEPTED,
        acceptedAt: harness.now(),
        total: Money.fromCents(400000),
        depositAmount: Money.fromCents(100000),
        createdAt: new Date("2026-04-01T12:00:00.000Z"),
      }),
      aProposal({
        id: "proposal-new",
        status: ProposalStatus.SENT,
        sentAt: harness.now(),
        total: Money.fromCents(200000),
        depositAmount: Money.fromCents(50000),
        publicCode: "PROP-NEW123",
        createdAt: new Date("2026-04-10T12:00:00.000Z"),
      }),
    );
    const useCase = new ListAdminProposalsUseCase(harness);

    const output = await useCase.execute();

    expect(output.items.map((item) => item.id)).toEqual([
      "proposal-new",
      "proposal-old",
    ]);
    expect(output.items[0]?.publicCode).toBe("PROP-NEW123");
    expect(output.metrics).toMatchObject({
      totalProposals: 2,
      openCount: 1,
      openValueCents: 200000,
      acceptedCount: 1,
      closedRevenueCents: 400000,
      averageTicketCents: 400000,
      conversionRatePct: 100,
    });
  });
});
