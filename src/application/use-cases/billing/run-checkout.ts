import type { Order } from "@/domain/entities/order";
import { Transaction } from "@/domain/entities/transaction";
import {
  CheckoutPendingError,
  IdempotencyConflictError,
  PaymentChargeNotCreatedError,
} from "@/application/errors/application-error";
import type { PaymentMethod } from "@/domain/enums/payment-method";
import type { ChargeResult, PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkContext, UnitOfWorkPort } from "@/application/ports/unit-of-work.port";

const CHECKOUT_RECONCILIATION_WINDOW_MS = 5 * 60 * 1000;

type CheckoutResult = { duplicate: boolean };
type CheckoutDetails<T> = Omit<T, "externalId" | "checkoutUrl" | "transactionId" | "duplicate">;
type CheckoutPlan<T> = { output: T } | {
  order: Order;
  description: string;
  details: CheckoutDetails<T>;
};
type Pending<T> = {
  checkoutVersion: 1;
  state: "pending" | "retryable";
  chargeAttemptAt?: number;
  fingerprint: string;
  orderId: string;
  description: string;
  details: CheckoutDetails<T>;
};
type Finished<T> = {
  checkoutVersion: 1;
  state: "finished";
  fingerprint: string;
  output: T;
};
type RecordValue<T> = Pending<T> | Finished<T>;
type Preparation<T> =
  | { kind: "complete"; output: T }
  | { kind: "charge"; intent: Pending<T>; create: boolean; order?: Order };

interface CheckoutOptions<T extends CheckoutResult> {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  scope: string;
  key: string;
  paymentMethod?: PaymentMethod;
  phone?: string;
  cpfCnpj?: string;
  request: readonly unknown[];
  exclusiveResource?: string;
  prepare(tx: UnitOfWorkContext): Promise<CheckoutPlan<T>>;
  afterReservation?(tx: UnitOfWorkContext, order: Order): Promise<void>;
  afterChargeRejected?(tx: UnitOfWorkContext, order: Order): Promise<void>;
  beforeFinish?(tx: UnitOfWorkContext, order: Order): Promise<void>;
  replayLegacy(tx: UnitOfWorkContext, value: unknown): Promise<T>;
  beforeRetry?(tx: UnitOfWorkContext): Promise<void>;
  beforeReplay?(tx: UnitOfWorkContext, output: T): Promise<void>;
  parseOutput(value: unknown): T;
  newTransactionId(): string;
}

async function fingerprint(request: readonly unknown[]): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(request));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function runCheckout<T extends CheckoutResult>(options: CheckoutOptions<T>): Promise<T> {
  const { unitOfWork, payments, scope, key } = options;
  const signature = await fingerprint(options.request);
  const resource = options.exclusiveResource && await fingerprint([options.exclusiveResource]);
  const resourceScope = `${scope}:resource`;

  function withCheckoutLock<R>(work: (tx: UnitOfWorkContext) => Promise<R>): Promise<R> {
    return unitOfWork.run(async (tx) => {
      if (!(await tx.idempotency.tryLock(scope, key))) {
        throw new CheckoutPendingError();
      }
      return work(tx);
    });
  }

  async function finish(tx: UnitOfWorkContext, output: T) {
    await tx.idempotency.set<Finished<T>>(scope, key, {
      checkoutVersion: 1,
      state: "finished",
      fingerprint: signature,
      output,
    });
    return output;
  }

  async function claimResource(tx: UnitOfWorkContext) {
    if (!resource) return;
    if (!(await tx.idempotency.tryLock(resourceScope, resource))) throw new CheckoutPendingError();
    const owner = await tx.idempotency.get<{ key: string }>(resourceScope, resource);
    if (owner) {
      const operation = await tx.idempotency.get<RecordValue<T>>(scope, owner.key);
      if (operation?.state === "finished") throw new IdempotencyConflictError();
      throw new CheckoutPendingError();
    }
    await tx.idempotency.set(resourceScope, resource, { key });
  }

  const prepared = await withCheckoutLock<Preparation<T>>(async (tx) => {
    const stored = await tx.idempotency.get<RecordValue<T> | { checkoutVersion?: never }>(scope, key);
    if (stored) await options.beforeRetry?.(tx);
    if (stored && stored.checkoutVersion !== 1) {
      const output = await options.replayLegacy(tx, stored);
      if (options.beforeReplay) {
        await options.beforeReplay(tx, output);
        await finish(tx, output);
      }
      return { kind: "complete", output: { ...output, duplicate: true } };
    }
    if (stored) {
      if (stored.fingerprint !== signature) throw new IdempotencyConflictError();
      if (stored.state === "finished") {
        await options.beforeReplay?.(tx, stored.output);
        return { kind: "complete", output: { ...stored.output, duplicate: true } };
      }
      const create = stored.state === "retryable";
      if (create) {
        await claimResource(tx);
        const order = await tx.orders.findById(stored.orderId);
        if (!order?.paymentMethod) throw new CheckoutPendingError();
        order.requestPayment(options.paymentMethod ?? order.paymentMethod);
        await tx.orders.save(order);
        await options.afterReservation?.(tx, order);
        const intent: Pending<T> = { ...stored, state: "pending", chargeAttemptAt: Date.now() };
        await tx.idempotency.set(scope, key, intent);
        return { kind: "charge", intent, create, order };
      }
      return { kind: "charge", intent: stored, create };
    }

    const plan = await options.prepare(tx);
    if ("output" in plan) {
      return { kind: "complete", output: await finish(tx, plan.output) };
    }

    await claimResource(tx);
    await tx.orders.save(plan.order);
    await options.afterReservation?.(tx, plan.order);
    const intent: Pending<T> = {
      checkoutVersion: 1,
      state: "pending",
      chargeAttemptAt: Date.now(),
      fingerprint: signature,
      orderId: plan.order.id,
      description: plan.description,
      details: plan.details,
    };
    await tx.idempotency.set(scope, key, intent);
    return { kind: "charge", intent, create: true, order: plan.order };
  });
  if (prepared.kind === "complete") return prepared.output;

  const { intent, create } = prepared;
  const order = prepared.order ?? await unitOfWork.run((tx) => tx.orders.findById(intent.orderId));
  const method = order?.paymentMethod;
  if (!order || !method) throw new CheckoutPendingError();

  const reference = { orderId: order.id, amountCents: order.total.toCents() };
  let charge: ChargeResult | null = null;
  let chargeAttemptAt = intent.chargeAttemptAt;
  if (!create) {
    charge = await payments.findCharge(reference);
    if (!charge) {
      const attemptAt = await withCheckoutLock(async (tx) => {
        const current = await tx.idempotency.get<RecordValue<T>>(scope, key);
        if (current?.state === "finished") {
          await options.beforeReplay?.(tx, current.output);
          return current;
        }
        const now = Date.now();
        if (
          current?.state !== "pending" ||
          current.chargeAttemptAt !== intent.chargeAttemptAt ||
          now - (current.chargeAttemptAt ?? order.createdAt.getTime()) < CHECKOUT_RECONCILIATION_WINDOW_MS
        ) {
          throw new CheckoutPendingError();
        }

        // A consulta voltou vazia após a janela de conciliação. Apenas quem
        // renova a reserva pode reenviar a criação com a mesma referência.
        await tx.idempotency.set(scope, key, { ...current, chargeAttemptAt: now });
        return now;
      });
      if (typeof attemptAt !== "number") return { ...attemptAt.output, duplicate: true };
      chargeAttemptAt = attemptAt;
    }
  }
  if (!charge) {
    try {
      charge = await payments.createCharge({
        ...reference,
        method,
        description: intent.description,
        phone: options.phone,
        cpfCnpj: options.cpfCnpj,
        customerEmail: order.clientEmail?.value,
        idempotencyKey: order.id,
      });
    } catch (error) {
      if (error instanceof PaymentChargeNotCreatedError) {
        await withCheckoutLock(async (tx) => {
          const current = await tx.idempotency.get<RecordValue<T>>(scope, key);
          if (current?.state === "pending" && current.chargeAttemptAt === chargeAttemptAt) {
            const failedOrder = await tx.orders.findById(current.orderId);
            if (!failedOrder) throw new CheckoutPendingError();
            failedOrder.fail();
            await tx.orders.save(failedOrder);
            await options.afterChargeRejected?.(tx, failedOrder);
            await tx.idempotency.set(scope, key, { ...current, state: "retryable" });
            if (resource) await tx.idempotency.remove(resourceScope, resource);
          }
        });
        throw error;
      }
      // A resposta pode ter sido perdida após a criação no provedor.
      throw new CheckoutPendingError();
    }
  }

  const confirmedCharge = charge;
  return withCheckoutLock(async (tx) => {
    const current = await tx.idempotency.get<RecordValue<T>>(scope, key);
    if (current?.state === "finished") return { ...current.output, duplicate: true };

    const transaction = Transaction.create({
      id: options.newTransactionId(),
      orderId: order.id,
      amount: order.total,
      method,
      externalId: confirmedCharge.externalId,
      createdAt: order.createdAt,
    });
    await tx.transactions.save(transaction);
    await options.beforeFinish?.(tx, order);
    return finish(tx, options.parseOutput({
      ...intent.details,
      externalId: confirmedCharge.externalId,
      checkoutUrl: confirmedCharge.checkoutUrl,
      transactionId: transaction.id,
      duplicate: false,
    }));
  });
}

export function matchesCheckoutOrder(
  order: Order,
  galleryId: string,
  photoIds: readonly string[],
): boolean {
  return order.galleryId === galleryId &&
    order.photoIds.length === photoIds.length &&
    photoIds.every((photoId) => order.photoIds.includes(photoId));
}
