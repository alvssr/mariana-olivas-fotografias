import { describe, expect, it } from "vitest";
import { QuoteRequest } from "@/domain/entities/quote-request";
import {
  BusinessRuleError,
  ValidationError,
} from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import { Phone } from "@/domain/value-objects/phone";

const base = {
  id: "quote-1",
  clientName: "Ana",
  email: Email.create("ana@example.com"),
  phone: Phone.create("11912345678"),
  eventType: "Casamento",
  eventDate: new Date("2026-06-01T12:00:00.000Z"),
  location: "São Paulo",
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
};

describe("QuoteRequest", () => {
  it("cria solicitação válida", () => {
    const quote = QuoteRequest.create(base);
    expect(quote.id).toBe("quote-1");
    expect(quote.message).toBe("");
    expect(quote.isConverted).toBe(false);
    expect(quote.linkedProposalId).toBeNull();
  });

  it("normaliza mensagem", () => {
    const quote = QuoteRequest.create({ ...base, message: "  Quero fotos  " });
    expect(quote.message).toBe("Quero fotos");
  });

  it("vincula proposta uma única vez", () => {
    const quote = QuoteRequest.create(base);
    quote.linkProposal("proposal-1");
    expect(quote.isConverted).toBe(true);
    expect(quote.linkedProposalId).toBe("proposal-1");
    expect(() => quote.linkProposal("proposal-2")).toThrow(BusinessRuleError);
  });

  it("rejeita nome, tipo ou local vazios", () => {
    expect(() => QuoteRequest.create({ ...base, clientName: " " })).toThrow(
      ValidationError,
    );
    expect(() => QuoteRequest.create({ ...base, eventType: "" })).toThrow(
      ValidationError,
    );
    expect(() => QuoteRequest.create({ ...base, location: "" })).toThrow(
      ValidationError,
    );
  });

  it("rejeita data de evento inválida", () => {
    expect(() =>
      QuoteRequest.create({ ...base, eventDate: new Date("x") }),
    ).toThrow(ValidationError);
  });

  it("rejeita link de proposta vazio", () => {
    const quote = QuoteRequest.create(base);
    expect(() => quote.linkProposal(" ")).toThrow(ValidationError);
  });
});
