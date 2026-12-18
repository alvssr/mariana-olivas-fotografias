import { ProposalStatus } from "../enums/proposal-status";
import {
  InvalidStateTransitionError,
  ProposalExpiredError,
  ValidationError,
} from "../errors/domain-error";
import type { Money } from "../value-objects/money";
import { requireNonEmptyString, requireValidDate } from "./validation";

export interface ProposalProps {
  id: string;
  quoteRequestId: string;
  title: string;
  total: Money;
  depositAmount: Money;
  expiresAt: Date;
  status?: ProposalStatus;
  createdAt?: Date;
  sentAt?: Date;
  acceptedAt?: Date;
  declinedAt?: Date;
}

/**
 * Máquina de estados determinística da proposta comercial.
 * Tabela fechada de transições impede saltos inválidos (Martin, 2017;
 * Fowler, State pattern). Sinal nunca excede o total.
 */
const PROPOSAL_TRANSITIONS: Record<ProposalStatus, readonly ProposalStatus[]> = {
  [ProposalStatus.DRAFT]: [ProposalStatus.SENT, ProposalStatus.CANCELLED],
  [ProposalStatus.SENT]: [
    ProposalStatus.VIEWED,
    ProposalStatus.ACCEPTED,
    ProposalStatus.DECLINED,
    ProposalStatus.EXPIRED,
    ProposalStatus.CANCELLED,
  ],
  [ProposalStatus.VIEWED]: [
    ProposalStatus.ACCEPTED,
    ProposalStatus.DECLINED,
    ProposalStatus.EXPIRED,
    ProposalStatus.CANCELLED,
  ],
  [ProposalStatus.ACCEPTED]: [],
  [ProposalStatus.DECLINED]: [],
  [ProposalStatus.EXPIRED]: [],
  [ProposalStatus.CANCELLED]: [],
};

export class Proposal {
  private readonly idValue: string;
  private readonly quoteRequestIdValue: string;
  private readonly titleValue: string;
  private readonly totalValue: Money;
  private readonly depositAmountValue: Money;
  private readonly expiresAtValue: Date;
  private readonly createdAtValue: Date;
  private sentAtValue: Date | null;
  private acceptedAtValue: Date | null;
  private declinedAtValue: Date | null;
  private statusValue: ProposalStatus;

  private constructor(props: ProposalProps) {
    this.idValue = requireNonEmptyString(props.id, "ID da proposta");
    this.quoteRequestIdValue = requireNonEmptyString(
      props.quoteRequestId,
      "ID da solicitação",
    );
    this.titleValue = requireNonEmptyString(props.title, "Título da proposta");
    this.totalValue = props.total;
    this.depositAmountValue = props.depositAmount;
    this.expiresAtValue = requireValidDate(props.expiresAt, "Validade da proposta");
    this.createdAtValue = requireValidDate(
      props.createdAt ?? new Date(),
      "Data de criação",
    );
    this.statusValue = props.status ?? ProposalStatus.DRAFT;
    this.sentAtValue = props.sentAt ? requireValidDate(props.sentAt, "Envio") : null;
    this.acceptedAtValue = props.acceptedAt
      ? requireValidDate(props.acceptedAt, "Aceite")
      : null;
    this.declinedAtValue = props.declinedAt
      ? requireValidDate(props.declinedAt, "Recusa")
      : null;

    if (!this.totalValue.isPositive()) {
      throw new ValidationError("Total da proposta deve ser positivo.");
    }
    if (this.depositAmountValue.isNegative()) {
      throw new ValidationError("Sinal da proposta não pode ser negativo.");
    }
    if (this.depositAmountValue.greaterThan(this.totalValue)) {
      throw new ValidationError("Sinal não pode exceder o total da proposta.");
    }
    if (this.expiresAtValue.getTime() <= this.createdAtValue.getTime()) {
      throw new ValidationError("Validade deve ser posterior à criação.");
    }
  }

  static create(props: ProposalProps): Proposal {
    return new Proposal(props);
  }

  get id(): string {
    return this.idValue;
  }

  get quoteRequestId(): string {
    return this.quoteRequestIdValue;
  }

  get title(): string {
    return this.titleValue;
  }

  get total(): Money {
    return this.totalValue;
  }

  get depositAmount(): Money {
    return this.depositAmountValue;
  }

  get expiresAt(): Date {
    return new Date(this.expiresAtValue.getTime());
  }

  get createdAt(): Date {
    return new Date(this.createdAtValue.getTime());
  }

  get sentAt(): Date | null {
    return this.sentAtValue ? new Date(this.sentAtValue.getTime()) : null;
  }

  get acceptedAt(): Date | null {
    return this.acceptedAtValue ? new Date(this.acceptedAtValue.getTime()) : null;
  }

  get declinedAt(): Date | null {
    return this.declinedAtValue ? new Date(this.declinedAtValue.getTime()) : null;
  }

  get status(): ProposalStatus {
    return this.statusValue;
  }

  get isExpired(): boolean {
    return this.statusValue === ProposalStatus.EXPIRED;
  }

  private assertTransition(to: ProposalStatus): void {
    if (!PROPOSAL_TRANSITIONS[this.statusValue].includes(to)) {
      throw new InvalidStateTransitionError(
        "Proposal",
        this.statusValue,
        to,
      );
    }
  }

  send(at: Date = new Date()): void {
    const when = requireValidDate(at, "Data de envio");
    this.assertTransition(ProposalStatus.SENT);
    if (when.getTime() > this.expiresAtValue.getTime()) {
      throw new ProposalExpiredError("Não é possível enviar proposta expirada.");
    }
    this.statusValue = ProposalStatus.SENT;
    this.sentAtValue = when;
  }

  markViewed(): void {
    this.assertTransition(ProposalStatus.VIEWED);
    this.statusValue = ProposalStatus.VIEWED;
  }

  assertCanAccept(at: Date): void {
    requireValidDate(at, "Data de aceite");
    this.assertTransition(ProposalStatus.ACCEPTED);
    if (at.getTime() > this.expiresAtValue.getTime()) {
      throw new ProposalExpiredError();
    }
  }

  accept(at: Date = new Date()): void {
    this.assertCanAccept(at);
    this.statusValue = ProposalStatus.ACCEPTED;
    this.acceptedAtValue = new Date(at.getTime());
  }

  decline(at: Date = new Date()): void {
    const when = requireValidDate(at, "Data de recusa");
    this.assertTransition(ProposalStatus.DECLINED);
    this.statusValue = ProposalStatus.DECLINED;
    this.declinedAtValue = when;
  }

  expire(): void {
    this.assertTransition(ProposalStatus.EXPIRED);
    this.statusValue = ProposalStatus.EXPIRED;
  }

  cancel(): void {
    this.assertTransition(ProposalStatus.CANCELLED);
    this.statusValue = ProposalStatus.CANCELLED;
  }
}
