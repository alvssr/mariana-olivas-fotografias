import { PaymentMethod } from "../enums/payment-method";
import { TransactionStatus } from "../enums/transaction-status";
import {
  InvalidStateTransitionError,
  ValidationError,
} from "../errors/domain-error";
import type { Money } from "../value-objects/money";
import { requireNonEmptyString, requireValidDate } from "./validation";

export interface TransactionProps {
  id: string;
  orderId: string;
  amount: Money;
  method: PaymentMethod;
  status?: TransactionStatus;
  externalId?: string;
  createdAt?: Date;
  processedAt?: Date;
  gatewayNet?: Money;
}

/**
 * Transação financeira vinculada a um pedido. Máquina de estados
 * determinística garante que um pagamento não "volte" nem seja reembolsado
 * antes de pago (idempotência e consistência — Kleppmann, DDIA).
 */
const TRANSACTION_TRANSITIONS: Record<
  TransactionStatus,
  readonly TransactionStatus[]
> = {
  [TransactionStatus.PENDING]: [
    TransactionStatus.AUTHORIZED,
    TransactionStatus.PAID,
    TransactionStatus.FAILED,
    TransactionStatus.CANCELLED,
  ],
  [TransactionStatus.AUTHORIZED]: [
    TransactionStatus.PAID,
    TransactionStatus.FAILED,
    TransactionStatus.CANCELLED,
  ],
  [TransactionStatus.PAID]: [TransactionStatus.REFUNDED],
  [TransactionStatus.FAILED]: [
    TransactionStatus.PENDING,
    TransactionStatus.CANCELLED,
  ],
  [TransactionStatus.REFUNDED]: [],
  [TransactionStatus.CANCELLED]: [],
};

export class Transaction {
  private readonly idValue: string;
  private readonly orderIdValue: string;
  private readonly amountValue: Money;
  private readonly methodValue: PaymentMethod;
  private readonly externalIdValue: string | null;
  private readonly createdAtValue: Date;
  private statusValue: TransactionStatus;
  private processedAtValue: Date | null;
  private gatewayNetValue: Money | null = null;

  private constructor(props: TransactionProps) {
    this.idValue = requireNonEmptyString(props.id, "ID da transação");
    this.orderIdValue = requireNonEmptyString(props.orderId, "ID do pedido");
    this.amountValue = props.amount;
    this.methodValue = props.method;
    this.statusValue = props.status ?? TransactionStatus.PENDING;
    this.externalIdValue = props.externalId
      ? requireNonEmptyString(props.externalId, "ID externo")
      : null;
    this.createdAtValue = requireValidDate(
      props.createdAt ?? new Date(),
      "Data de criação",
    );
    this.processedAtValue = props.processedAt
      ? requireValidDate(props.processedAt, "Data de processamento")
      : null;

    if (!this.amountValue.isPositive()) {
      throw new ValidationError("Valor da transação deve ser positivo.");
    }
    if (props.gatewayNet) this.recordGatewayNet(props.gatewayNet);
  }

  static create(props: TransactionProps): Transaction {
    return new Transaction(props);
  }

  get id(): string {
    return this.idValue;
  }

  get orderId(): string {
    return this.orderIdValue;
  }

  get amount(): Money {
    return this.amountValue;
  }

  get gatewayNet(): Money | null {
    return this.gatewayNetValue;
  }

  recordGatewayNet(amount: Money): void {
    if (amount.toCents() < 0 || amount.toCents() > this.amount.toCents()) {
      throw new ValidationError("Valor líquido inválido para a transação.");
    }
    this.gatewayNetValue = amount;
  }

  get method(): PaymentMethod {
    return this.methodValue;
  }

  get status(): TransactionStatus {
    return this.statusValue;
  }

  get externalId(): string | null {
    return this.externalIdValue;
  }

  get createdAt(): Date {
    return new Date(this.createdAtValue.getTime());
  }

  get processedAt(): Date | null {
    return this.processedAtValue
      ? new Date(this.processedAtValue.getTime())
      : null;
  }

  private assertTransition(to: TransactionStatus): void {
    if (!TRANSACTION_TRANSITIONS[this.statusValue].includes(to)) {
      throw new InvalidStateTransitionError(
        "Transaction",
        this.statusValue,
        to,
      );
    }
  }

  authorize(): void {
    this.assertTransition(TransactionStatus.AUTHORIZED);
    this.statusValue = TransactionStatus.AUTHORIZED;
  }

  markPaid(at: Date = new Date()): void {
    const when = requireValidDate(at, "Data de pagamento");
    this.assertTransition(TransactionStatus.PAID);
    this.statusValue = TransactionStatus.PAID;
    this.processedAtValue = when;
  }

  fail(): void {
    this.assertTransition(TransactionStatus.FAILED);
    this.statusValue = TransactionStatus.FAILED;
  }

  refund(): void {
    this.assertTransition(TransactionStatus.REFUNDED);
    this.statusValue = TransactionStatus.REFUNDED;
  }

  cancel(): void {
    this.assertTransition(TransactionStatus.CANCELLED);
    this.statusValue = TransactionStatus.CANCELLED;
  }

  retry(): void {
    this.assertTransition(TransactionStatus.PENDING);
    this.statusValue = TransactionStatus.PENDING;
  }
}
