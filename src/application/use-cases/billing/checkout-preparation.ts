import { CheckoutPendingError, IdempotencyConflictError } from "@/application/errors/application-error";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";
import {
  CHECKOUT_RECORD_VERSION,
  isCheckoutRecord,
  type CheckoutOptions,
  type CheckoutPreparation,
  type CheckoutRecord,
  type CheckoutResult,
  type PendingCheckout,
  type StoredCheckout,
} from "./checkout-contracts";
import type { CheckoutIdempotency } from "./checkout-idempotency";

/**
 * Resolve a fase de preparação de um checkout dentro do lock de idempotência:
 * replay concluído, retomada de pendência, replay legado ou nova reserva.
 */
export async function prepareCheckout<T extends CheckoutResult>(
  tx: UnitOfWorkContext,
  options: CheckoutOptions<T>,
  idempotency: CheckoutIdempotency<T>,
  signature: string,
  ready = false,
): Promise<CheckoutPreparation<T> | (() => Promise<void>)> {
  const stored = await idempotency.read(tx);
  if (!stored) {
    if (!ready && options.beforeNewCheckout) return options.beforeNewCheckout(tx);
    return startNewCheckout(tx, options, idempotency, signature);
  }

  await options.beforeRetry?.(tx);
  if (!isCheckoutRecord(stored)) {
    return replayLegacyCheckout(tx, options, idempotency, stored);
  }
  return resumeOrReplayCheckout(tx, options, idempotency, stored, signature);
}

async function replayLegacyCheckout<T extends CheckoutResult>(
  tx: UnitOfWorkContext,
  options: CheckoutOptions<T>,
  idempotency: CheckoutIdempotency<T>,
  stored: StoredCheckout<T>,
): Promise<CheckoutPreparation<T>> {
  const output = await options.replayLegacy(tx, stored);
  if (options.beforeReplay) {
    await options.beforeReplay(tx, output);
    await idempotency.finish(tx, output);
  }
  return { kind: "complete", output: { ...output, duplicate: true } };
}

async function resumeOrReplayCheckout<T extends CheckoutResult>(
  tx: UnitOfWorkContext,
  options: CheckoutOptions<T>,
  idempotency: CheckoutIdempotency<T>,
  stored: CheckoutRecord<T>,
  signature: string,
): Promise<CheckoutPreparation<T>> {
  if (stored.fingerprint !== signature) throw new IdempotencyConflictError();
  if (stored.state === "finished") {
    await options.beforeReplay?.(tx, stored.output);
    return { kind: "complete", output: { ...stored.output, duplicate: true } };
  }
  const create = stored.state === "retryable";
  if (!create) {
    return { kind: "charge", intent: stored, create };
  }
  return retryRejectedCheckout(tx, options, idempotency, stored);
}

async function retryRejectedCheckout<T extends CheckoutResult>(
  tx: UnitOfWorkContext,
  options: CheckoutOptions<T>,
  idempotency: CheckoutIdempotency<T>,
  stored: PendingCheckout<T>,
): Promise<CheckoutPreparation<T>> {
  await options.beforeChargeRetry?.(tx);
  await idempotency.claimResource(tx);
  const order = await tx.orders.findByIdForUpdate(stored.orderId);
  if (!order?.paymentMethod) throw new CheckoutPendingError();
  order.requestPayment(options.paymentMethod ?? order.paymentMethod);
  await tx.orders.save(order);
  await options.afterReservation?.(tx, order);

  const intent: PendingCheckout<T> = {
    ...stored,
    state: "pending",
    chargeAttemptAt: Math.max(Date.now(), (stored.chargeAttemptAt ?? 0) + 1),
  };
  await idempotency.save(tx, intent);
  return { kind: "charge", intent, create: true, order };
}

async function startNewCheckout<T extends CheckoutResult>(
  tx: UnitOfWorkContext,
  options: CheckoutOptions<T>,
  idempotency: CheckoutIdempotency<T>,
  signature: string,
): Promise<CheckoutPreparation<T>> {
  const plan = await options.prepare(tx);
  if ("output" in plan) {
    return { kind: "complete", output: await idempotency.finish(tx, plan.output) };
  }

  await idempotency.claimResource(tx);
  await tx.orders.save(plan.order);
  await options.afterReservation?.(tx, plan.order);

  const intent: PendingCheckout<T> = {
    checkoutVersion: CHECKOUT_RECORD_VERSION,
    state: "pending",
    chargeAttemptAt: Date.now(),
    fingerprint: signature,
    orderId: plan.order.id,
    description: plan.description,
    details: plan.details,
  };
  await idempotency.save(tx, intent);
  return { kind: "charge", intent, create: true, order: plan.order };
}
