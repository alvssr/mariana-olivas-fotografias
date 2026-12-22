import { describe, expect, it } from "vitest";
import { Proposal, ProposalItem } from "@/domain/entities/proposal";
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
    expect(proposal.isExpired(createdAt)).toBe(true);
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

  it.each([-1, 0, 1])("aplica o mesmo vencimento às respostas em %i ms", (offset) => {
    const at = new Date(expiresAt.getTime() + offset);
    for (const respond of [
      (proposal: Proposal) => proposal.accept(at),
      (proposal: Proposal) => proposal.counterPropose("Ajustar prazo de entrega", at),
      (proposal: Proposal) => proposal.decline(at),
    ]) {
      const proposal = Proposal.create({ ...base, status: ProposalStatus.SENT });
      expect(proposal.isExpired(at)).toBe(offset >= 0);
      if (offset < 0) expect(() => respond(proposal)).not.toThrow();
      else {
        expect(() => respond(proposal)).toThrow(ProposalExpiredError);
        expect(proposal.status).toBe(ProposalStatus.SENT);
      }
    }
  });

  it("estados terminais não transicionam", () => {
    const accepted = Proposal.create(base);
    accepted.send(new Date("2026-01-02T10:00:00.000Z"));
    accepted.accept(new Date("2026-01-03T10:00:00.000Z"));
    expect(() => accepted.cancel()).toThrow(InvalidStateTransitionError);
    expect(() => accepted.expire()).toThrow(InvalidStateTransitionError);
  });
});

function anItem(description: string, quantity: number, unitPriceCents: number) {
  return ProposalItem.create({
    description,
    quantity,
    unitPrice: Money.fromCents(unitPriceCents),
  });
}

describe("ProposalItem", () => {
  it("multiplica quantidade pelo valor unitário", () => {
    const item = anItem("Cobertura 8h", 3, 125000);
    expect(item.quantity).toBe(3);
    expect(item.subtotal.toCents()).toBe(375000);
  });

  it("rejeita quantidade inválida e valor negativo", () => {
    expect(() => anItem("Item", 0, 1000)).toThrow(ValidationError);
    expect(() => anItem("Item", 1.5, 1000)).toThrow(ValidationError);
    expect(() => anItem("Item", 1, -1)).toThrow(ValidationError);
    expect(() => anItem("   ", 1, 1000)).toThrow(ValidationError);
  });
});

describe("Proposal com plano comercial", () => {
  it("conserva o total explícito ao atualizar proposta legada sem itens", () => {
    const proposal = Proposal.create(base);
    proposal.updatePlan({ title: "Revisão do contrato" });
    expect(proposal.items).toEqual([]);
    expect(proposal.subtotal.isZero()).toBe(true);
    expect(proposal.total).toEqual(base.total);
  });

  it("aplica os limites comerciais sem alterar um plano rejeitado", () => {
    const proposal = Proposal.create({ ...base, deadlineDays: 3650 });
    expect(() => proposal.updatePlan({ deadlineDays: 3651 })).toThrow(ValidationError);
    expect(() => Proposal.create({ ...base, durationMinutes: 1441 })).toThrow(ValidationError);
    expect(proposal.deadlineDays).toBe(3650);
  });

  it("deriva o subtotal dos itens e aceita desconto", () => {
    const proposal = Proposal.create({
      ...base,
      items: [anItem("Cobertura 8h", 2, 200000), anItem("Álbum 30x30", 1, 100000)],
      discount: Money.fromCents(50000),
      total: Money.fromCents(450000),
      depositAmount: Money.fromCents(150000),
      paymentTerms: "50% no aceite, 50% na entrega",
      deadlineDays: 30,
    });

    expect(proposal.subtotal.toCents()).toBe(500000);
    expect(proposal.discount.toCents()).toBe(50000);
    expect(proposal.total.toCents()).toBe(450000);
    expect(proposal.items).toHaveLength(2);
    expect(proposal.paymentTerms).toBe("50% no aceite, 50% na entrega");
    expect(proposal.deadlineDays).toBe(30);
  });

  it("exige total igual ao subtotal menos o desconto", () => {
    expect(() =>
      Proposal.create({
        ...base,
        items: [anItem("Cobertura", 1, 300000)],
        total: Money.fromCents(500000),
      }),
    ).toThrow(ValidationError);
  });

  it("impede desconto acima do subtotal ou sem itens", () => {
    expect(() =>
      Proposal.create({
        ...base,
        items: [anItem("Cobertura", 1, 100000)],
        discount: Money.fromCents(200000),
        total: Money.fromCents(1),
      }),
    ).toThrow(ValidationError);
    expect(() =>
      Proposal.create({ ...base, discount: Money.fromCents(1000) }),
    ).toThrow(ValidationError);
  });

  it("gera código público determinístico a partir do id", () => {
    const proposal = Proposal.create(base);
    expect(proposal.publicCode).toBe("PROP-POSAL1");
    expect(proposal.publicCode).toMatch(/^[A-Z0-9][A-Z0-9-]{3,39}$/);
  });

  it("rejeita código público fora do formato", () => {
    expect(() =>
      Proposal.create({ ...base, publicCode: "abc" }),
    ).toThrow(ValidationError);
    expect(() =>
      Proposal.create({ ...base, publicCode: "código inválido" }),
    ).toThrow(ValidationError);
  });

  it("normaliza o código público para maiúsculas", () => {
    const proposal = Proposal.create({ ...base, publicCode: "prop-abc123" });
    expect(proposal.publicCode).toBe("PROP-ABC123");
  });

  it("atualiza o plano preservando identidade e código público", () => {
    const proposal = Proposal.create({
      ...base,
      publicCode: "PROP-ABC123",
      items: [anItem("Cobertura", 1, 500000)],
    });

    proposal.updatePlan({
      title: "Proposta revisada",
      items: [anItem("Cobertura", 2, 200000)],
      discount: Money.fromCents(50000),
      paymentTerms: "Pix integral",
      deadlineDays: 45,
      expiresAt: new Date("2026-03-01T10:00:00.000Z"),
    });

    expect(proposal.id).toBe("proposal-1");
    expect(proposal.publicCode).toBe("PROP-ABC123");
    expect(proposal.title).toBe("Proposta revisada");
    expect(proposal.subtotal.toCents()).toBe(400000);
    expect(proposal.total.toCents()).toBe(350000);
    expect(proposal.depositAmount.toCents()).toBe(150000);
    expect(proposal.deadlineDays).toBe(45);
    expect(proposal.expiresAt.toISOString()).toBe(
      new Date("2026-03-01T10:00:00.000Z").toISOString(),
    );
  });

  it("bloqueia atualização com total inconsistente ou sinal acima do total", () => {
    const proposal = Proposal.create({
      ...base,
      items: [anItem("Cobertura", 1, 500000)],
    });

    expect(() =>
      proposal.updatePlan({
        items: [anItem("Cobertura", 1, 100000)],
        total: Money.fromCents(500000),
      }),
    ).toThrow(ValidationError);
    expect(() =>
      proposal.updatePlan({ depositAmount: Money.fromCents(600000) }),
    ).toThrow(ValidationError);
    expect(proposal.total.toCents()).toBe(500000);
  });
});

describe("Proposal contra-proposta", () => {
  it("registra pedido de ajuste do cliente e retorna para SENT no reenvio", () => {
    const proposal = Proposal.create(base);
    proposal.send(new Date("2026-01-02T10:00:00.000Z"));
    const at = new Date("2026-01-03T10:00:00.000Z");

    proposal.counterPropose("Podemos incluir o álbum impresso?", at);

    expect(proposal.status).toBe(ProposalStatus.COUNTER_PROPOSAL);
    expect(proposal.counterProposalMessage).toBe(
      "Podemos incluir o álbum impresso?",
    );
    expect(proposal.counterProposedAt?.toISOString()).toBe(at.toISOString());

    proposal.send(new Date("2026-01-04T10:00:00.000Z"));

    expect(proposal.status).toBe(ProposalStatus.SENT);
    expect(proposal.counterProposalMessage).toBeNull();
    expect(proposal.counterProposedAt).toBeNull();
  });

  it("permite contra-proposta após visualização", () => {
    const proposal = Proposal.create(base);
    proposal.send(new Date("2026-01-02T10:00:00.000Z"));
    proposal.markViewed();
    proposal.counterPropose("Ajustar o prazo de entrega.", new Date("2026-01-03T10:00:00.000Z"));
    expect(proposal.status).toBe(ProposalStatus.COUNTER_PROPOSAL);
  });

  it("bloqueia contra-proposta em rascunho ou estado terminal", () => {
    const draft = Proposal.create(base);
    expect(() => draft.counterPropose("Quero ajustar o valor.")).toThrow(
      InvalidStateTransitionError,
    );

    const accepted = Proposal.create(base);
    accepted.send(new Date("2026-01-02T10:00:00.000Z"));
    accepted.accept(new Date("2026-01-03T10:00:00.000Z"));
    expect(() => accepted.counterPropose("Quero ajustar o valor.")).toThrow(
      InvalidStateTransitionError,
    );
  });

  it("exige mensagem não vazia", () => {
    const proposal = Proposal.create(base);
    proposal.send(new Date("2026-01-02T10:00:00.000Z"));
    expect(() => proposal.counterPropose("   ", new Date("2026-01-03T10:00:00.000Z"))).toThrow(ValidationError);
  });
});
