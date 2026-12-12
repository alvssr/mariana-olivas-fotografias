import { describe, expect, it } from "vitest";
import { Proposal } from "@/domain/entities/proposal";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import {
  InvalidStateTransitionError,
  ProposalExpiredError,
  ValidationError,
} from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";

const createdAt = new Date("2026-01-01T10:00:00.000Z");
const expiresAt = new Date("2026-02-01T10:00:00.000Z");

const base = {
  id: "proposal-1",
  quoteRequestId: "quote-1",
  title: "Proposta Casamento",
  total: Money.fromCents(500000),
  depositAmount: Money.fromCents(150000),
  expiresAt,
  createdAt,
};

describe("Proposal", () => {
  it("nasce em DRAFT", () => {
    const proposal = Proposal.create(base);
    expect(proposal.status).toBe(ProposalStatus.DRAFT);
    expect(proposal.sentAt).toBeNull();
    expect(proposal.acceptedAt).toBeNull();
  });

  it("rejeita total não positivo e sinal acima do total", () => {
    expect(() =>
      Proposal.create({ ...base, total: Money.zero() }),
    ).toThrow(ValidationError);
    expect(() =>
      Proposal.create({
        ...base,
        depositAmount: Money.fromCents(500001),
      }),
    ).toThrow(ValidationError);
  });

  it("rejeita sinal negativo", () => {
    expect(() =>
      Proposal.create({
        ...base,
        depositAmount: Money.fromCents(-1),
      }),
    ).toThrow(ValidationError);
  });

  it("rejeita validade anterior à criação", () => {
    expect(() =>
      Proposal.create({ ...base, expiresAt: createdAt }),
    ).toThrow(ValidationError);
  });

  it("percorre DRAFT -> SENT -> VIEWED -> ACCEPTED", () => {
    const proposal = Proposal.create(base);
    const sentAt = new Date("2026-01-02T10:00:00.000Z");
    const acceptedAt = new Date("2026-01-03T10:00:00.000Z");

    proposal.send(sentAt);
    expect(proposal.status).toBe(ProposalStatus.SENT);
    expect(proposal.sentAt?.toISOString()).toBe(sentAt.toISOString());

    proposal.markViewed();
    expect(proposal.status).toBe(ProposalStatus.VIEWED);

    proposal.accept(acceptedAt);
    expect(proposal.status).toBe(ProposalStatus.ACCEPTED);
    expect(proposal.acceptedAt?.toISOString()).toBe(acceptedAt.toISOString());
  });

  it("permite recusar proposta enviada", () => {
    const proposal = Proposal.create(base);
    proposal.send(new Date("2026-01-02T10:00:00.000Z"));
    proposal.decline(new Date("2026-01-03T10:00:00.000Z"));
    expect(proposal.status).toBe(ProposalStatus.DECLINED);
    expect(proposal.declinedAt).not.toBeNull();
  });

  it("expira proposta enviada", () => {
    const proposal = Proposal.create(base);
    proposal.send(new Date("2026-01-02T10:00:00.000Z"));
    proposal.expire();
    expect(proposal.status).toBe(ProposalStatus.EXPIRED);
    expect(proposal.isExpired).toBe(true);
  });

  it("cancela proposta em rascunho", () => {
    const proposal = Proposal.create(base);
    proposal.cancel();
    expect(proposal.status).toBe(ProposalStatus.CANCELLED);
  });

  it("bloqueia transições inválidas", () => {
    const proposal = Proposal.create(base);
    expect(() => proposal.accept()).toThrow(InvalidStateTransitionError);
    expect(() => proposal.markViewed()).toThrow(InvalidStateTransitionError);

    proposal.send(new Date("2026-01-02T10:00:00.000Z"));
    expect(() =>
      proposal.send(new Date("2026-01-02T10:00:00.000Z")),
    ).toThrow(InvalidStateTransitionError);
  });

  it("não envia proposta após a validade", () => {
    const proposal = Proposal.create(base);
    expect(() => proposal.send(new Date("2026-03-01T10:00:00.000Z"))).toThrow(
      ProposalExpiredError,
    );
    expect(proposal.status).toBe(ProposalStatus.DRAFT);
  });

  it("não aceita proposta após a validade", () => {
    const proposal = Proposal.create(base);
    proposal.send(new Date("2026-01-02T10:00:00.000Z"));
    expect(() =>
      proposal.accept(new Date("2026-03-01T10:00:00.000Z")),
    ).toThrow(ProposalExpiredError);
    expect(proposal.status).toBe(ProposalStatus.SENT);
  });

  it("estados terminais não transicionam", () => {
    const accepted = Proposal.create(base);
    accepted.send(new Date("2026-01-02T10:00:00.000Z"));
    accepted.accept(new Date("2026-01-03T10:00:00.000Z"));
    expect(() => accepted.cancel()).toThrow(InvalidStateTransitionError);
    expect(() => accepted.expire()).toThrow(InvalidStateTransitionError);
  });
});
