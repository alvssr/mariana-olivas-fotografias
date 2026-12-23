import type { ProposalStatus } from "../enums/proposal-status";
import { getPreviousQuoteStatus, QUOTE_STATUS_TRANSITIONS, QuoteRequestStatus } from "../enums/quote-request-status";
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
  eventTime?: string | null;
  location: string;
  message?: string;
  status?: QuoteRequestStatus;
  linkedProposalId?: string;
  linkedGalleryId?: string;
  createdAt?: Date;
}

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
  private eventTimeValue: string | null;
  private locationValue: string;
  private messageValue: string;
  private readonly createdAtValue: Date;
  private statusValue: QuoteRequestStatus;
  private linkedProposalIdValue: string | null;
  private linkedGalleryIdValue: string | null;

  private constructor(props: QuoteRequestProps) {
    this.idValue = requireNonEmptyString(props.id, "ID da solicitação");
    this.clientNameValue = requireNonEmptyString(props.clientName, "Nome do cliente");
    this.emailValue = props.email;
    this.phoneValue = props.phone;
    this.eventTypeValue = requireNonEmptyString(props.eventType, "Tipo de evento");
    this.eventDateValue = requireValidDate(props.eventDate, "Data do evento");
    this.eventTimeValue = props.eventTime ?? null;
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
    this.linkedGalleryIdValue = props.linkedGalleryId ?? null;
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

  get eventTime(): string | null {
    return this.eventTimeValue;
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

  get linkedGalleryId(): string | null {
    return this.linkedGalleryIdValue;
  }

  get isAnonymized(): boolean {
    const email = this.emailValue.value;
    return email.startsWith("anonimizado+") && email.endsWith("@example.invalid");
  }

  /** Vincula o álbum cadastrado sem alterar o andamento do lead. */
  linkGallery(galleryId: string): void {
    this.linkedGalleryIdValue = requireNonEmptyString(galleryId, "ID do álbum");
  }

  get isConverted(): boolean {
    return this.linkedProposalIdValue !== null;
  }

  /** Move o lead uma etapa válida, preservando os vínculos já registrados. */
  updateStatus(to: QuoteRequestStatus, proposalStatus?: ProposalStatus): void {
    if (
      !QUOTE_STATUS_TRANSITIONS[this.statusValue].includes(to) &&
      getPreviousQuoteStatus(this.statusValue, proposalStatus) !== to
    ) {
      throw new InvalidStateTransitionError("QuoteRequest", this.statusValue, to);
    }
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
    this.eventTimeValue = null;
    this.locationValue = "Local anonimizado";
  }
}
