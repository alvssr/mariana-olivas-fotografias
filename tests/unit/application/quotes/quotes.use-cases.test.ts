import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { InvalidStateTransitionError } from "@/domain/errors/domain-error";
import { CreateQuoteRequestUseCase } from "@/application/use-cases/quotes/create-quote-request.use-case";
import { UpdateQuoteStatusUseCase } from "@/application/use-cases/quotes/update-quote-status.use-case";
import { NotFoundError } from "@/application/errors/application-error";
import { aQuoteRequest, createHarness, FIXED_NOW } from "../../../support/in-memory";

describe("CreateQuoteRequestUseCase", () => {
  it("cria solicitação com consentimento LGPD e persiste", async () => {
    const harness = createHarness();
    const useCase = new CreateQuoteRequestUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      logger: harness.logger,
      idFactory: () => "quote-1",
      now: harness.now,
    });

    const output = await useCase.execute({
      clientName: "Ana Souza",
      email: "ana@example.com",
      phone: "11912345678",
      eventType: "Casamento",
      eventDate: "2026-09-12T12:00:00.000Z",
      location: "São Paulo",
      message: "Quero fotos",
      privacyConsent: true,
    });

    expect(output.id).toBe("quote-1");
    expect(output.status).toBe(QuoteRequestStatus.NEW);
    expect(output.createdAt).toBe(FIXED_NOW.toISOString());
    expect(harness.repositories.quoteRequests.all()).toHaveLength(1);
  });

  it("rejeita domínio de e-mail com rótulo inválido", async () => {
    const harness = createHarness();
    const useCase = new CreateQuoteRequestUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      logger: harness.logger,
      idFactory: () => "quote-1",
      now: harness.now,
    });

    await expect(
      useCase.execute({
        clientName: "Ana Souza",
        email: "ana@-studio.com",
        phone: "11912345678",
        eventType: "Casamento",
        eventDate: "2026-09-12T12:00:00.000Z",
        location: "São Paulo",
        message: "Quero fotos",
        privacyConsent: true,
      }),
    ).rejects.toBeInstanceOf(ZodError);
    expect(harness.repositories.quoteRequests.all()).toHaveLength(0);
  });

  it("rejeita e-mail com ponto inicial na parte local", async () => {
    const harness = createHarness();
    const useCase = new CreateQuoteRequestUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      logger: harness.logger,
      idFactory: () => "quote-1",
      now: harness.now,
    });

    await expect(
      useCase.execute({
        clientName: "Ana Souza",
        email: ".ana@example.com",
        phone: "11912345678",
        eventType: "Casamento",
        eventDate: "2026-09-12T12:00:00.000Z",
        location: "São Paulo",
        message: "Quero fotos",
        privacyConsent: true,
      }),
    ).rejects.toBeInstanceOf(ZodError);
    expect(harness.repositories.quoteRequests.all()).toHaveLength(0);
  });

  it("rejeita ausência de consentimento LGPD", async () => {
    const harness = createHarness();
    const useCase = new CreateQuoteRequestUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      logger: harness.logger,
    });

    await expect(
      useCase.execute({
        clientName: "Ana Souza",
        email: "ana@example.com",
        phone: "11912345678",
        eventType: "Casamento",
        eventDate: "2026-09-12T12:00:00.000Z",
        location: "São Paulo",
        privacyConsent: false,
      }),
    ).rejects.toBeInstanceOf(ZodError);
  });
});

describe("UpdateQuoteStatusUseCase", () => {
  it("atualiza status no CRM", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    const useCase = new UpdateQuoteStatusUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      logger: harness.logger,
      now: harness.now,
    });

    const output = await useCase.execute({
      quoteRequestId: "quote-1",
      status: QuoteRequestStatus.IN_REVIEW,
    });

    expect(output.status).toBe(QuoteRequestStatus.IN_REVIEW);
    expect(
      harness.repositories.quoteRequests.all()[0]!.status,
    ).toBe(QuoteRequestStatus.IN_REVIEW);
  });

  it("rejeita salto inválido de status", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    const useCase = new UpdateQuoteStatusUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      logger: harness.logger,
    });

    await expect(
      useCase.execute({
        quoteRequestId: "quote-1",
        status: QuoteRequestStatus.WON,
      }),
    ).rejects.toBeInstanceOf(InvalidStateTransitionError);
  });

  it("lança NotFound quando a solicitação não existe", async () => {
    const harness = createHarness();
    const useCase = new UpdateQuoteStatusUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      logger: harness.logger,
    });

    await expect(
      useCase.execute({
        quoteRequestId: "inexistente",
        status: QuoteRequestStatus.IN_REVIEW,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
