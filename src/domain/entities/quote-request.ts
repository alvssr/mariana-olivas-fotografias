import { QuoteRequestStatus } from "../enums/quote-request-status";
import {
  BusinessRuleError,
  InvalidStateTransitionError,
} from "../errors/domain-error";
import type { Email } from "../value-objects/email";
import type { Phone } from "../value-objects/phone";
import { requireNonEmptyString, requireValidDate } from "./validation";

export interface QuoteRequestProps {
  id: string;
  clientName: string;
  email: Email;
  phone: Phone;
  eventType: string;
  eventDate: Date;
  location: string;
  message?: string;
  status?: QuoteRequestStatus;
  linkedProposalId?: string;
  createdAt?: Date;
}

/**
 * Fluxo determinístico do CRM de orçamentos (Kanban). Transições
 * fechadas impedem saltos inválidos de status (Martin, Clean Architecture).
 */
const QUOTE_STATUS_TRANSITIONS: Record<
  QuoteRequestStatus,
  readonly QuoteRequestStatus[]
> = {
  [QuoteRequestStatus.NEW]: [
    QuoteRequestStatus.IN_REVIEW,
    QuoteRequestStatus.LOST,
  ],
  [QuoteRequestStatus.IN_REVIEW]: [
    QuoteRequestStatus.PROPOSAL_SENT,
    QuoteRequestStatus.LOST,
  ],
  [QuoteRequestStatus.PROPOSAL_SENT]: [
    QuoteRequestStatus.IN_REVIEW,
    QuoteRequestStatus.WON,
    QuoteRequestStatus.LOST,
  ],
  [QuoteRequestStatus.WON]: [],
  [QuoteRequestStatus.LOST]: [],
};

/**
 * Solicitação de orçamento do funil de captação. Guarda apenas dados
 * necessários (LGPD — minimização, Art. 6º, III).
 */
export class QuoteRequest {
  private readonly idValue: string;
  private clientNameValue: string;
  private emailValue: Email;
  private phoneValue: Phone;
  private readonly eventTypeValue: string;
  private readonly eventDateValue: Date;
  private locationValue: string;
  private messageValue: string;
  private readonly createdAtValue: Date;
  private statusValue: QuoteRequestStatus;
  private linkedProposalIdValue: string | null;

  private constructor(props: QuoteRequestProps) {
    this.idValue = requireNonEmptyString(props.id, "ID da solicitação");
    this.clientNameValue = requireNonEmptyString(props.clientName, "Nome do cliente");
    this.emailValue = props.email;
    this.phoneValue = props.phone;
    this.eventTypeValue = requireNonEmptyString(props.eventType, "Tipo de evento");
    this.eventDateValue = requireValidDate(props.eventDate, "Data do evento");
    this.locationValue = requireNonEmptyString(props.location, "Local do evento");
    this.messageValue = props.message?.trim() ?? "";
    this.statusValue = props.status ?? QuoteRequestStatus.NEW;
    this.createdAtValue = requireValidDate(
      props.createdAt ?? new Date(),
      "Data de criação",
    );
    this.linkedProposalIdValue = props.linkedProposalId
      ? requireNonEmptyString(props.linkedProposalId, "ID da proposta")
      : null;
  }

  static create(props: QuoteRequestProps): QuoteRequest {
    return new QuoteRequest(props);
  }

  get id(): string {
    return this.idValue;
  }

  get clientName(): string {
    return this.clientNameValue;
  }

  get email(): Email {
    return this.emailValue;
  }

  get phone(): Phone {
    return this.phoneValue;
  }

  get eventType(): string {
    return this.eventTypeValue;
  }

  get eventDate(): Date {
    return new Date(this.eventDateValue.getTime());
  }

  get location(): string {
    return this.locationValue;
  }

  get message(): string {
    return this.messageValue;
  }

  get status(): QuoteRequestStatus {
    return this.statusValue;
  }

  get createdAt(): Date {
    return new Date(this.createdAtValue.getTime());
  }

  get linkedProposalId(): string | null {
    return this.linkedProposalIdValue;
  }

  get isConverted(): boolean {
    return this.linkedProposalIdValue !== null;
  }

  private assertTransition(to: QuoteRequestStatus): void {
    if (!QUOTE_STATUS_TRANSITIONS[this.statusValue].includes(to)) {
      throw new InvalidStateTransitionError("QuoteRequest", this.statusValue, to);
    }
  }

  updateStatus(to: QuoteRequestStatus): void {
    this.assertTransition(to);
    this.statusValue = to;
  }

  linkProposal(proposalId: string): void {
    if (this.linkedProposalIdValue !== null) {
      throw new BusinessRuleError("Solicitação já vinculada a uma proposta.");
    }
    this.linkedProposalIdValue = requireNonEmptyString(proposalId, "ID da proposta");
  }

  /**
   * Direito à eliminação/anonimização (LGPD, Art. 18). Remove dados
   * pessoais mantendo apenas o registro estatístico do funil.
   */
  anonymize(anonymousEmail: Email, anonymousPhone: Phone): void {
    this.clientNameValue = "Cliente anonimizado";
    this.emailValue = anonymousEmail;
    this.phoneValue = anonymousPhone;
    this.messageValue = "";
    this.locationValue = "Local anonimizado";
  }
}
