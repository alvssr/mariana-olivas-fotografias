import { ProposalStatus } from "../enums/proposal-status";
import {
  BusinessRuleError,
  InvalidStateTransitionError,
  ProposalExpiredError,
  ValidationError,
} from "../errors/domain-error";
import { Money } from "../value-objects/money";
import {
  evaluateProposalAmounts,
  isProposalPlanQuantity,
  PROPOSAL_PLAN_LIMITS,
  sumProposalSubtotals,
  type ProposalAmountIssue,
} from "../value-objects/proposal-plan";
import {
  requireIntegerAtLeast,
  requireNonEmptyString,
  requireValidDate,
} from "./validation";

export interface ProposalItemProps {
  description: string;
  quantity: number;
  unitPrice: Money;
}

/** Linha orçamentária da proposta (descrição, quantidade e valor unitário). */
export class ProposalItem {
  private constructor(
    private readonly descriptionValue: string,
    private readonly quantityValue: number,
    private readonly unitPriceValue: Money,
  ) {}

  static create(props: ProposalItemProps): ProposalItem {
    const description = requireNonEmptyString(
      props.description,
      "Descrição do item",
    );
    const quantity = requireIntegerAtLeast(
      props.quantity,
      1,
      "Quantidade do item",
    );
    if (props.unitPrice.isNegative()) {
      throw new ValidationError("Valor unitário do item não pode ser negativo.");
    }
    return new ProposalItem(description, quantity, props.unitPrice);
  }

  get description(): string {
    return this.descriptionValue;
  }

  get quantity(): number {
    return this.quantityValue;
  }

  get unitPrice(): Money {
    return this.unitPriceValue;
  }

  get subtotal(): Money {
    return this.unitPriceValue.multiply(this.quantityValue);
  }
}

/** Termos negociados da proposta, independentes das preferências do lead. */
export interface ProposalServiceDetails {
  eventLocation: string;
  eventTime: string | null;
  introduction: string;
  includedScope: string;
  excludedScope: string;
  previewBusinessDays: number | null;
  finalDeliveryBusinessDays: number | null;
  /** Campo legado aceito na leitura de propostas antigas; não é mais exigido. */
  includesRaw?: boolean;
  balanceTerms: string;
  reschedulingTerms: string;
  usageTerms: string;
}

export interface ProposalProps {
  id: string;
  quoteRequestId: string;
  title: string;
  total?: Money;
  depositAmount: Money;
  expiresAt: Date;
  status?: ProposalStatus;
  createdAt?: Date;
  sentAt?: Date;
  acceptedAt?: Date;
  declinedAt?: Date;
  /** Código público compartilhável com o cliente (ex.: PROP-ABC123). */
  publicCode?: string;
  pinHash?: string | null;
  items?: ProposalItem[];
  discount?: Money;
  paymentTerms?: string;
  deadlineDays?: number;
  serviceType?: string;
  durationMinutes?: number;
  includedPhotos?: number;
  extraPhotoPrice?: Money;
  travelFee?: Money;
  scopeNotes?: string;
  serviceDetails?: ProposalServiceDetails | null;
  extraHourPrice?: Money | null;
  paymentCondition?: string;
  counterProposalMessage?: string | null;
  counterProposedAt?: Date | null;
}

export interface ProposalPlanUpdate {
  title?: string;
  items?: ProposalItem[];
  discount?: Money;
  total?: Money;
  depositAmount?: Money;
  paymentTerms?: string;
  deadlineDays?: number;
  expiresAt?: Date;
  serviceType?: string;
  durationMinutes?: number;
  includedPhotos?: number;
  extraPhotoPrice?: Money;
  travelFee?: Money;
  scopeNotes?: string;
  serviceDetails?: ProposalServiceDetails;
  extraHourPrice?: Money | null;
  paymentCondition?: string;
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
    ProposalStatus.COUNTER_PROPOSAL,
    ProposalStatus.ACCEPTED,
    ProposalStatus.DECLINED,
    ProposalStatus.EXPIRED,
    ProposalStatus.CANCELLED,
  ],
  [ProposalStatus.VIEWED]: [
    ProposalStatus.COUNTER_PROPOSAL,
    ProposalStatus.ACCEPTED,
    ProposalStatus.DECLINED,
    ProposalStatus.EXPIRED,
    ProposalStatus.CANCELLED,
  ],
  [ProposalStatus.COUNTER_PROPOSAL]: [
    ProposalStatus.SENT,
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

const PUBLIC_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{3,39}$/;

/** A validade termina no próprio instante do vencimento. */
export function isProposalDeadlineReached(expiresAt: Date, at: Date): boolean {
  return at.getTime() >= expiresAt.getTime();
}

function defaultPublicCode(id: string): string {
  const compact = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return `PROP-${compact.slice(-6).padStart(6, "0")}`;
}

const AMOUNT_ERRORS: Record<ProposalAmountIssue, string> = {
  negativeDiscount: "Desconto não pode ser negativo.",
  discountWithoutItems: "Desconto exige itens na proposta.",
  discountAboveSubtotal: "Desconto não pode exceder o subtotal.",
  inconsistentTotal: "Total deve corresponder ao subtotal menos o desconto.",
  nonPositiveTotal: "Total da proposta deve ser positivo.",
  negativeDeposit: "Sinal da proposta não pode ser negativo.",
  depositAboveTotal: "Sinal não pode exceder o total da proposta.",
};

function resolvePlanTotal(
  items: readonly ProposalItem[], discount: Money, deposit: Money, statedTotal?: Money,
): Money {
  const { total, issues } = evaluateProposalAmounts(
    items.map((item) => item.subtotal), discount, deposit, statedTotal,
  );
  const issue = issues[0];
  if (issue) throw new ValidationError(AMOUNT_ERRORS[issue]);
  return total;
}

function requirePlanQuantity(value: number, field: keyof typeof PROPOSAL_PLAN_LIMITS, label: string): number {
  if (!isProposalPlanQuantity(value, field)) {
    throw new ValidationError(`${label} deve ser um inteiro entre 0 e ${PROPOSAL_PLAN_LIMITS[field]}.`);
  }
  return value;
}

export class Proposal {
  private readonly idValue: string;
  private readonly quoteRequestIdValue: string;
  private titleValue: string;
  private totalValue: Money;
  private depositAmountValue: Money;
  private expiresAtValue: Date;
  private readonly createdAtValue: Date;
  private sentAtValue: Date | null;
  private acceptedAtValue: Date | null;
  private declinedAtValue: Date | null;
  private statusValue: ProposalStatus;
  private readonly publicCodeValue: string;
  private pinHashValue: string | null;
  private itemsValue: ProposalItem[];
  private discountValue: Money;
  private paymentTermsValue: string;
  private deadlineDaysValue: number;
  private serviceTypeValue: string;
  private durationMinutesValue: number;
  private includedPhotosValue: number;
  private extraPhotoPriceValue: Money;
  private travelFeeValue: Money;
  private scopeNotesValue: string;
  private serviceDetailsValue: ProposalServiceDetails | null;
  private extraHourPriceValue: Money | null;
  private paymentConditionValue: string;
  private counterProposalMessageValue: string | null;
  private counterProposedAtValue: Date | null;

  private constructor(props: ProposalProps) {
    this.idValue = requireNonEmptyString(props.id, "ID da proposta");
    this.quoteRequestIdValue = requireNonEmptyString(
      props.quoteRequestId,
      "ID da solicitação",
    );
    this.titleValue = requireNonEmptyString(props.title, "Título da proposta");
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
    this.publicCodeValue = this.validatePublicCode(
      props.publicCode ?? defaultPublicCode(this.idValue),
    );
    this.itemsValue = props.items ? [...props.items] : [];
    this.discountValue = props.discount ?? Money.zero();
    this.totalValue = resolvePlanTotal(this.itemsValue, this.discountValue, this.depositAmountValue, props.total);
    this.paymentTermsValue = props.paymentTerms?.trim() ?? "";
    this.deadlineDaysValue = requirePlanQuantity(
      props.deadlineDays ?? 0,
      "deadlineDays",
      "Prazo em dias",
    );
    this.serviceTypeValue = props.serviceType?.trim() ?? "";
    this.durationMinutesValue = requirePlanQuantity(
      props.durationMinutes ?? 0,
      "durationMinutes",
      "Duração do ensaio",
    );
    this.includedPhotosValue = requirePlanQuantity(
      props.includedPhotos ?? 0,
      "includedPhotos",
      "Fotos incluídas",
    );
    this.extraPhotoPriceValue = props.extraPhotoPrice ?? Money.zero();
    if (this.extraPhotoPriceValue.isNegative()) {
      throw new ValidationError("Valor da foto extra não pode ser negativo.");
    }
    this.travelFeeValue = props.travelFee ?? Money.zero();
    if (this.travelFeeValue.isNegative()) {
      throw new ValidationError("Taxa de deslocamento não pode ser negativa.");
    }
    this.scopeNotesValue = props.scopeNotes?.trim() ?? "";
    this.serviceDetailsValue = props.serviceDetails ? { ...props.serviceDetails } : null;
    this.extraHourPriceValue = props.extraHourPrice ?? null;
    if (this.extraHourPriceValue?.isNegative()) {
      throw new ValidationError("Valor da hora extra não pode ser negativo.");
    }
    this.paymentConditionValue = props.paymentCondition?.trim() ?? "";
    this.pinHashValue = props.pinHash ?? null;
    this.counterProposalMessageValue = props.counterProposalMessage?.trim()
      ? props.counterProposalMessage.trim()
      : null;
    this.counterProposedAtValue = props.counterProposedAt
      ? requireValidDate(props.counterProposedAt, "Contra-proposta")
      : null;

    this.assertPlanDates(this.expiresAtValue);
  }

  private validatePublicCode(value: string): string {
    const code = requireNonEmptyString(value, "Código público").toUpperCase();
    if (!PUBLIC_CODE_PATTERN.test(code)) {
      throw new ValidationError(
        "Código público deve usar letras, números e hífen (ex.: PROP-ABC123).",
      );
    }
    return code;
  }

  private assertPlanDates(expiresAt: Date): void {
    if (isProposalDeadlineReached(expiresAt, this.createdAtValue)) {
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

  /** Indica expiração registrada ou por prazo de uma proposta ainda em aberto. */
  isExpired(at: Date = new Date()): boolean {
    return this.statusValue === ProposalStatus.EXPIRED ||
      (PROPOSAL_TRANSITIONS[this.statusValue].length > 0 &&
        isProposalDeadlineReached(this.expiresAtValue, at));
  }

  get pinHash(): string | null {
    return this.pinHashValue;
  }

  setPinHash(hash: string): void {
    this.pinHashValue = requireNonEmptyString(hash, "Hash do PIN");
  }

  get publicCode(): string {
    return this.publicCodeValue;
  }

  get items(): ProposalItem[] {
    return [...this.itemsValue];
  }

  get discount(): Money {
    return this.discountValue;
  }

  get subtotal(): Money {
    return sumProposalSubtotals(this.itemsValue.map((item) => item.subtotal));
  }

  get paymentTerms(): string {
    return this.paymentTermsValue;
  }

  get deadlineDays(): number {
    return this.deadlineDaysValue;
  }

  get serviceType(): string {
    return this.serviceTypeValue;
  }

  get durationMinutes(): number {
    return this.durationMinutesValue;
  }

  get includedPhotos(): number {
    return this.includedPhotosValue;
  }

  get extraPhotoPrice(): Money {
    return this.extraPhotoPriceValue;
  }

  get travelFee(): Money {
    return this.travelFeeValue;
  }

  get scopeNotes(): string {
    return this.scopeNotesValue;
  }

  get serviceDetails(): ProposalServiceDetails | null {
    return this.serviceDetailsValue ? { ...this.serviceDetailsValue } : null;
  }

  get extraHourPrice(): Money | null {
    return this.extraHourPriceValue;
  }

  get paymentCondition(): string {
    return this.paymentConditionValue;
  }

  get counterProposalMessage(): string | null {
    return this.counterProposalMessageValue;
  }

  get counterProposedAt(): Date | null {
    return this.counterProposedAtValue
      ? new Date(this.counterProposedAtValue.getTime())
      : null;
  }

  /** Edita o plano comercial mantendo identidade, código público e histórico. */
  updatePlan(changes: ProposalPlanUpdate): void {
    if (this.statusValue === ProposalStatus.ACCEPTED) {
      throw new BusinessRuleError("O plano comercial de uma proposta aceita não pode ser alterado.");
    }
    const nextTitle = requireNonEmptyString(
      changes.title ?? this.titleValue,
      "Título da proposta",
    );
    const nextItems = changes.items ?? this.itemsValue;
    const nextDiscount = changes.discount ?? this.discountValue;
    const nextDeposit = changes.depositAmount ?? this.depositAmountValue;
    const nextTotal = resolvePlanTotal(
      nextItems, nextDiscount, nextDeposit, changes.total ?? (nextItems.length ? undefined : this.totalValue),
    );
    const nextExpiresAt = changes.expiresAt
      ? requireValidDate(changes.expiresAt, "Validade da proposta")
      : this.expiresAtValue;
    this.assertPlanDates(nextExpiresAt);
    const nextDeadline =
      changes.deadlineDays !== undefined
        ? requirePlanQuantity(changes.deadlineDays, "deadlineDays", "Prazo em dias")
        : this.deadlineDaysValue;
    const nextDuration =
      changes.durationMinutes !== undefined
        ? requirePlanQuantity(changes.durationMinutes, "durationMinutes", "Duração do ensaio")
        : this.durationMinutesValue;
    const nextIncludedPhotos =
      changes.includedPhotos !== undefined
        ? requirePlanQuantity(changes.includedPhotos, "includedPhotos", "Fotos incluídas")
        : this.includedPhotosValue;
    const nextExtraPhotoPrice = changes.extraPhotoPrice ?? this.extraPhotoPriceValue;
    if (nextExtraPhotoPrice.isNegative()) {
      throw new ValidationError("Valor da foto extra não pode ser negativo.");
    }
    const nextTravelFee = changes.travelFee ?? this.travelFeeValue;
    if (nextTravelFee.isNegative()) {
      throw new ValidationError("Taxa de deslocamento não pode ser negativa.");
    }
    if (changes.extraHourPrice?.isNegative()) {
      throw new ValidationError("Valor da hora extra não pode ser negativo.");
    }

    this.titleValue = nextTitle;
    this.itemsValue = [...nextItems];
    this.discountValue = nextDiscount;
    this.totalValue = nextTotal;
    this.depositAmountValue = nextDeposit;
    this.expiresAtValue = nextExpiresAt;
    this.deadlineDaysValue = nextDeadline;
    this.durationMinutesValue = nextDuration;
    this.includedPhotosValue = nextIncludedPhotos;
    this.extraPhotoPriceValue = nextExtraPhotoPrice;
    this.travelFeeValue = nextTravelFee;
    if (changes.paymentTerms !== undefined) {
      this.paymentTermsValue = changes.paymentTerms.trim();
    }
    if (changes.serviceType !== undefined) {
      this.serviceTypeValue = changes.serviceType.trim();
    }
    if (changes.scopeNotes !== undefined) {
      this.scopeNotesValue = changes.scopeNotes.trim();
    }
    if (changes.serviceDetails !== undefined) {
      this.serviceDetailsValue = { ...changes.serviceDetails };
    }
    if (changes.extraHourPrice !== undefined) {
      this.extraHourPriceValue = changes.extraHourPrice;
    }
    if (changes.paymentCondition !== undefined) {
      this.paymentConditionValue = changes.paymentCondition.trim();
    }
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
    if (this.isExpired(when)) {
      throw new ProposalExpiredError("Não é possível enviar proposta expirada.");
    }
    this.statusValue = ProposalStatus.SENT;
    this.sentAtValue = when;
    this.counterProposalMessageValue = null;
    this.counterProposedAtValue = null;
  }

  markViewed(): void {
    this.assertTransition(ProposalStatus.VIEWED);
    this.statusValue = ProposalStatus.VIEWED;
  }

  /** Cliente pede ajuste: mensagem fica registrada para o CRM. */
  counterPropose(message: string, at: Date = new Date()): void {
    const respondedAt = requireValidDate(at, "Data da contra-proposta");
    this.assertResponseTransition(ProposalStatus.COUNTER_PROPOSAL, respondedAt);
    const text = requireNonEmptyString(message, "Mensagem da contra-proposta");
    this.counterProposalMessageValue = text;
    this.counterProposedAtValue = respondedAt;
    this.statusValue = ProposalStatus.COUNTER_PROPOSAL;
  }

  assertCanAccept(at: Date): void {
    requireValidDate(at, "Data de aceite");
    this.assertResponseTransition(ProposalStatus.ACCEPTED, at);
  }

  accept(at: Date = new Date()): void {
    this.assertCanAccept(at);
    this.statusValue = ProposalStatus.ACCEPTED;
    this.acceptedAtValue = new Date(at.getTime());
  }

  decline(at: Date = new Date()): void {
    const when = requireValidDate(at, "Data de recusa");
    this.assertResponseTransition(ProposalStatus.DECLINED, when);
    this.statusValue = ProposalStatus.DECLINED;
    this.declinedAtValue = when;
  }

  private assertResponseTransition(to: ProposalStatus, at: Date): void {
    if (this.statusValue !== ProposalStatus.EXPIRED) this.assertTransition(to);
    if (this.isExpired(at)) throw new ProposalExpiredError();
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
