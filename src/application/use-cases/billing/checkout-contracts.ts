import type { Order } from "@/domain/entities/order";
import type { PaymentMethod } from "@/domain/enums/payment-method";
import type { CreateChargeInput, PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkContext, UnitOfWorkPort } from "@/application/ports/unit-of-work.port";

/** Versão do registro de idempotência do checkout (contrato persistido). */
export const CHECKOUT_RECORD_VERSION = 1 as const;

/** Janela mínima antes de reconciliar uma cobrança ausente no provedor. */
export const CHECKOUT_RECONCILIATION_WINDOW_MS = 5 * 60 * 1000;

export interface CheckoutResult {
  duplicate: boolean;
}

export type CheckoutDetails<T> = Omit<
  T,
  "externalId" | "checkoutUrl" | "transactionId" | "duplicate" | "payment"
>;

export type CheckoutPlan<T> =
  | { output: T }
  | {
      order: Order;
      description: string;
      details: CheckoutDetails<T>;
    };

export interface PendingCheckout<T> {
  checkoutVersion: typeof CHECKOUT_RECORD_VERSION;
  state: "pending" | "retryable";
  chargeAttemptAt?: number;
  fingerprint: string;
  orderId: string;
  description: string;
  details: CheckoutDetails<T>;
}

export interface FinishedCheckout<T> {
  checkoutVersion: typeof CHECKOUT_RECORD_VERSION;
  state: "finished";
  fingerprint: string;
  output: T;
}

export type CheckoutRecord<T> = PendingCheckout<T> | FinishedCheckout<T>;

/** Registro legado sem versão, sujeito a replay controlado pelo caso de uso. */
export type StoredCheckout<T> = CheckoutRecord<T> | { checkoutVersion?: never };

export type CheckoutPreparation<T> =
  | { kind: "complete"; output: T }
  | {
      kind: "charge";
      intent: PendingCheckout<T>;
      create: boolean;
      order?: Order;
    };

export interface CheckoutOptions<T extends CheckoutResult> {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  scope: string;
  key: string;
  paymentMethod?: PaymentMethod;
  phone?: string;
  cpfCnpj?: string;
  customerName?: string;
  card?: CreateChargeInput["card"];
  request: readonly unknown[];
  exclusiveResource?: string;
  /** Preflight in the transaction; run the returned gateway work after releasing the lock. */
  beforeNewCheckout?(tx: UnitOfWorkContext): Promise<() => Promise<void>>;
  prepare(tx: UnitOfWorkContext): Promise<CheckoutPlan<T>>;
  afterReservation?(tx: UnitOfWorkContext, order: Order): Promise<void>;
  afterChargeRejected?(tx: UnitOfWorkContext, order: Order): Promise<void>;
  beforeFinish?(tx: UnitOfWorkContext, order: Order): Promise<void>;
  replayLegacy(tx: UnitOfWorkContext, value: unknown): Promise<T>;
  beforeRetry?(tx: UnitOfWorkContext): Promise<void>;
  /** Revalidates legacy reservations before sending another charge creation request. */
  beforeChargeRetry?(tx: UnitOfWorkContext): Promise<void>;
  beforeReplay?(tx: UnitOfWorkContext, output: T): Promise<void>;
  parseOutput(value: unknown): T;
  newTransactionId(): string;
}

/** Verifica se o valor armazenado pertence ao formato versionado atual. */
export function isCheckoutRecord<T extends CheckoutResult>(
  value: StoredCheckout<T> | null,
): value is CheckoutRecord<T> {
  return value !== null && value.checkoutVersion === CHECKOUT_RECORD_VERSION;
}

/** Verifica se o registro versionado está concluído. */
export function isFinishedRecord<T extends CheckoutResult>(
  value: StoredCheckout<T> | null,
): value is FinishedCheckout<T> {
  return isCheckoutRecord(value) && value.state === "finished";
}

/** Verifica se o registro versionado está pendente de cobrança. */
export function isPendingRecord<T extends CheckoutResult>(
  value: StoredCheckout<T> | null,
): value is PendingCheckout<T> {
  return isCheckoutRecord(value) && value.state === "pending";
}
