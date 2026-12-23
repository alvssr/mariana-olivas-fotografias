import { OrderStatus } from "../enums/order-status";
import { OrderType } from "../enums/order-type";
import type { PaymentMethod } from "../enums/payment-method";
import {
  InvalidStateTransitionError,
  ValidationError,
} from "../errors/domain-error";
import type { Email } from "../value-objects/email";
import { Money } from "../value-objects/money";
import type { Phone } from "../value-objects/phone";
import type { OrderItem } from "./order-item";
import { requireNonEmptyString, requireValidDate } from "./validation";

/** Registro da intervenção administrativa, preservado nas transições posteriores. */
export interface OrderStatusOverride {
  manualOverride: true;
  reason: string;
  updatedBy: string;
  updatedAt: string;
  transactionId: string;
  status: OrderStatus.PAID | OrderStatus.REFUNDED | OrderStatus.CANCELLED;
}

export interface OrderProps {
  id: string;
  type: OrderType;
  items: readonly OrderItem[];
  status?: OrderStatus;
  clientEmail?: Email;
  clientPhone?: Phone;
  galleryId?: string;
  photoIds?: readonly string[];
  paymentMethod?: PaymentMethod;
  createdAt?: Date;
  paidAt?: Date;
  cancelledAt?: Date;
  disputedAt?: Date;
  refundedAt?: Date;
  discount?: Money;
  statusOverride?: OrderStatusOverride;
}

/**
 * Pedido com máquina de estados determinística e total derivado dos itens
 * (nunca de float). Transições fora da tabela são rejeitadas — evita
 * inconsistências financeiras (Kleppmann, DDIA — transações e invariantes).
 */
const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.AWAITING_PAYMENT, OrderStatus.CANCELLED],
  [OrderStatus.AWAITING_PAYMENT]: [
    OrderStatus.PAID,
    OrderStatus.FAILED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.PAID]: [OrderStatus.DELIVERED, OrderStatus.REFUNDED],
  [OrderStatus.FAILED]: [
    OrderStatus.AWAITING_PAYMENT,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.DELIVERED]: [OrderStatus.REFUNDED],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.REFUNDED]: [],
};

export class Order {
  private readonly idValue: string;
  private readonly typeValue: OrderType;
  private readonly itemsValue: OrderItem[];
  private readonly galleryIdValue: string | null;
  private readonly photoIdsValue: string[];
  private readonly createdAtValue: Date;
  private statusValue: OrderStatus;
  private clientEmailValue: Email | null;
  private clientPhoneValue: Phone | null;
  private paymentMethodValue: PaymentMethod | null;
  private paidAtValue: Date | null;
  private cancelledAtValue: Date | null;
  private disputedAtValue: Date | null;
  private refundedAtValue: Date | null;
  private readonly discountValue: Money | null;
  private statusOverrideValue: Readonly<OrderStatusOverride> | null;

  private constructor(props: OrderProps) {
    this.idValue = requireNonEmptyString(props.id, "ID do pedido");
    this.typeValue = props.type;
    this.itemsValue = [...props.items];
    this.statusValue = props.status ?? OrderStatus.PENDING;
    this.clientEmailValue = props.clientEmail ?? null;
    this.clientPhoneValue = props.clientPhone ?? null;
    this.galleryIdValue = props.galleryId
      ? requireNonEmptyString(props.galleryId, "ID da galeria")
      : null;
    this.photoIdsValue = (props.photoIds ?? []).map((photoId) =>
      requireNonEmptyString(photoId, "ID da foto do pedido"),
    );
    if (new Set(this.photoIdsValue).size !== this.photoIdsValue.length) {
      throw new ValidationError("Pedido não pode conter fotos duplicadas.");
    }
    this.paymentMethodValue = props.paymentMethod ?? null;
    this.createdAtValue = requireValidDate(
      props.createdAt ?? new Date(),
      "Data de criação",
    );
    this.paidAtValue = props.paidAt
      ? requireValidDate(props.paidAt, "Data de pagamento")
      : null;
    this.cancelledAtValue = props.cancelledAt
      ? requireValidDate(props.cancelledAt, "Data de cancelamento")
      : null;
    this.disputedAtValue = props.disputedAt
      ? requireValidDate(props.disputedAt, "Data de disputa")
      : null;
    this.refundedAtValue = props.refundedAt
      ? requireValidDate(props.refundedAt, "Data de estorno")
      : null;
    this.discountValue = props.discount ?? null;
    if (this.discountValue?.isNegative()) {
      throw new ValidationError("Desconto do pedido não pode ser negativo.");
    }
    this.statusOverrideValue = props.statusOverride
      ? { ...props.statusOverride }
      : null;

    if (this.itemsValue.length === 0) {
      throw new ValidationError("Pedido exige ao menos um item.");
    }
    if (this.total.isZero() || this.total.isNegative()) {
      throw new ValidationError("Total do pedido deve ser positivo.");
    }
  }

  static create(props: OrderProps): Order {
    return new Order(props);
  }

  get id(): string {
    return this.idValue;
  }

  get type(): OrderType {
    return this.typeValue;
  }

  get items(): readonly OrderItem[] {
    return [...this.itemsValue];
  }

  get status(): OrderStatus {
    return this.statusValue;
  }

  get clientEmail(): Email | null {
    return this.clientEmailValue;
  }

  get clientPhone(): Phone | null {
    return this.clientPhoneValue;
  }

  get galleryId(): string | null {
    return this.galleryIdValue;
  }

  /** Compras do carrinho guardam direitos por mídia e podem abranger vários álbuns. */
  get isAlbumCart(): boolean {
    return this.type === OrderType.ALBUM && this.galleryId === null;
  }

  get photoIds(): readonly string[] {
    return [...this.photoIdsValue];
  }

  get paymentMethod(): PaymentMethod | null {
    return this.paymentMethodValue;
  }

  get createdAt(): Date {
    return new Date(this.createdAtValue.getTime());
  }

  get paidAt(): Date | null {
    return this.paidAtValue ? new Date(this.paidAtValue.getTime()) : null;
  }

  get cancelledAt(): Date | null {
    return this.cancelledAtValue
      ? new Date(this.cancelledAtValue.getTime())
      : null;
  }

  get disputedAt(): Date | null {
    return this.disputedAtValue
      ? new Date(this.disputedAtValue.getTime())
      : null;
  }

  get isDisputed(): boolean {
    return this.disputedAtValue !== null;
  }

  get refundedAt(): Date | null {
    return this.refundedAtValue ? new Date(this.refundedAtValue.getTime()) : null;
  }

  /** Desconto aplicado na compra; nulo quando não registrado no pedido legado. */
  get discount(): Money | null {
    return this.discountValue;
  }

  get statusOverride(): Readonly<OrderStatusOverride> | null {
    return this.statusOverrideValue && { ...this.statusOverrideValue };
  }

  /** Registra uma intervenção sem substituir a trilha existente. */
  recordStatusOverride(audit: OrderStatusOverride): void {
    if (this.statusOverrideValue || audit.status !== this.statusValue) {
      throw new ValidationError("Auditoria incompatível com o status do pedido.");
    }
    this.statusOverrideValue = { ...audit };
  }

  get total(): Money {
    return this.itemsValue.reduce(
      (sum, item) => sum.add(item.subtotal),
      Money.zero(),
    );
  }

  get isPaid(): boolean {
    return (
      this.statusValue === OrderStatus.PAID ||
      this.statusValue === OrderStatus.DELIVERED
    );
  }

  /** Remove os contatos do cliente do pedido (LGPD — direito à eliminação). */
  anonymizeClient(): void {
    this.clientEmailValue = null;
    this.clientPhoneValue = null;
  }

  private assertTransition(to: OrderStatus): void {
    if (!ORDER_TRANSITIONS[this.statusValue].includes(to)) {
      throw new InvalidStateTransitionError("Order", this.statusValue, to);
    }
  }

  addItem(item: OrderItem): void {
    if (this.statusValue !== OrderStatus.PENDING) {
      throw new InvalidStateTransitionError(
        "Order",
        this.statusValue,
        "ADD_ITEM",
      );
    }
    this.itemsValue.push(item);
  }

  requestPayment(method: PaymentMethod): void {
    this.assertTransition(OrderStatus.AWAITING_PAYMENT);
    this.statusValue = OrderStatus.AWAITING_PAYMENT;
    this.paymentMethodValue = method;
  }

  confirmPayment(at: Date = new Date()): void {
    const when = requireValidDate(at, "Data de pagamento");
    this.assertTransition(OrderStatus.PAID);
    this.statusValue = OrderStatus.PAID;
    this.paidAtValue = when;
  }

  fail(): void {
    this.assertTransition(OrderStatus.FAILED);
    this.statusValue = OrderStatus.FAILED;
  }

  deliver(): void {
    this.assertTransition(OrderStatus.DELIVERED);
    this.statusValue = OrderStatus.DELIVERED;
  }

  refund(at: Date = new Date()): void {
    this.assertTransition(OrderStatus.REFUNDED);
    this.refundedAtValue = requireValidDate(at, "Data de estorno");
    this.statusValue = OrderStatus.REFUNDED;
  }

  cancel(at: Date = new Date()): void {
    const when = requireValidDate(at, "Data de cancelamento");
    this.assertTransition(OrderStatus.CANCELLED);
    this.statusValue = OrderStatus.CANCELLED;
    this.cancelledAtValue = when;
  }

  /** Marca disputa/chargeback ativo; suspende emissão de novos originais. */
  markDisputed(at: Date = new Date()): void {
    this.disputedAtValue = requireValidDate(at, "Data de disputa");
  }

  /** Restores delivery after settlement of the active chargeback. */
  clearDispute(): void {
    this.disputedAtValue = null;
  }
}
