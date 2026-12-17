import { describe, expect, it } from "vitest";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { BusinessRuleError, InvalidStateTransitionError } from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";
import { NotFoundError } from "@/application/errors/application-error";
import { CreateProposalUseCase } from "@/application/use-cases/proposals/create-proposal.use-case";
import { AcceptProposalAndCreateDepositUseCase } from "@/application/use-cases/proposals/accept-proposal-and-create-deposit.use-case";
import { GetProposalUseCase } from "@/application/use-cases/proposals/get-proposal.use-case";
import {
  aProposal,
  aQuoteRequest,
  createHarness,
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
    const useCase = new GetProposalUseCase({
      unitOfWork: harness.unitOfWork,
    });

    const output = await useCase.execute({ id: "proposal-1" });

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
    const useCase = new GetProposalUseCase({
      unitOfWork: harness.unitOfWork,
    });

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
    const useCase = new AcceptProposalAndCreateDepositUseCase({
      unitOfWork: harness.unitOfWork,
      payments: harness.payments,
      idempotency: harness.idempotency,
      logger: harness.logger,
      idFactory: harness.idFactory,
      now: harness.now,
    });

    const output = await useCase.execute({
      proposalId: "proposal-1",
      paymentMethod: "PIX",
      idempotencyKey: "deposit-key-0001",
      customerEmail: "ana@example.com",
    });

    expect(output.proposalStatus).toBe(ProposalStatus.ACCEPTED);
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
    const useCase = new AcceptProposalAndCreateDepositUseCase({
      unitOfWork: harness.unitOfWork,
      payments: harness.payments,
      idempotency: harness.idempotency,
      logger: harness.logger,
      idFactory: harness.idFactory,
      now: harness.now,
    });
    const input = {
      proposalId: "proposal-1",
      paymentMethod: "PIX" as const,
      idempotencyKey: "deposit-key-0001",
    };

    const first = await useCase.execute(input);
    const second = await useCase.execute(input);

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
    const useCase = new AcceptProposalAndCreateDepositUseCase({
      unitOfWork: harness.unitOfWork,
      payments: harness.payments,
      idempotency: harness.idempotency,
      logger: harness.logger,
      now: harness.now,
    });
    await useCase.execute({
      proposalId: "proposal-1",
      paymentMethod: "PIX",
      idempotencyKey: "deposit-key-0001",
    });

    await expect(
      useCase.execute({
        proposalId: "proposal-1",
        paymentMethod: "PIX",
        idempotencyKey: "deposit-key-0002",
      }),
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
    const useCase = new AcceptProposalAndCreateDepositUseCase({
      unitOfWork: harness.unitOfWork,
      payments: harness.payments,
      idempotency: harness.idempotency,
      logger: harness.logger,
      now: harness.now,
    });

    await expect(
      useCase.execute({
        proposalId: "proposal-1",
        paymentMethod: "PIX",
        idempotencyKey: "deposit-key-0001",
      }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });
});
