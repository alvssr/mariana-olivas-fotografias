import type { Order } from "@/domain/entities/order";
import type { PaymentMethod } from "@/domain/enums/payment-method";
import {
  CheckoutPendingError,
  PaymentChargeNotCreatedError,
} from "@/application/errors/application-error";
import type {
  ChargeReference,
  ChargeResult,
} from "@/application/ports/payment-gateway.port";
import {
  CHECKOUT_RECONCILIATION_WINDOW_MS,
  isFinishedRecord,
  isPendingRecord,
  type CheckoutOptions,
  type CheckoutResult,
  type PendingCheckout,
} from "./checkout-contracts";
import type { CheckoutIdempotency } from "./checkout-idempotency";

interface ChargeContext<T extends CheckoutResult> {
  options: CheckoutOptions<T>;
  idempotency: CheckoutIdempotency<T>;
  order: Order;
  method: PaymentMethod;
  intent: PendingCheckout<T>;
}

type ChargeResolution<T> =
  | { kind: "duplicate"; output: T }
  | { kind: "ready"; charge: ChargeResult };

/**
 * Localiza a cobrança existente ou cria uma nova. Respostas ambíguas mantêm a
 * reserva pendente para conciliação futura; rejeição definitiva marca o pedido
 * como falho e libera a retentativa com o mesmo pedido.
 */
export async function resolveCheckoutCharge<T extends CheckoutResult>(
  context: ChargeContext<T>,
  create: boolean,
): Promise<ChargeResolution<T>> {
  const reference: ChargeReference = {
    orderId: context.order.id,
    amountCents: context.order.total.toCents(),
  };
  let charge: ChargeResult | null = null;
  let chargeAttemptAt = context.intent.chargeAttemptAt;

  if (!create) {
    charge = await context.options.payments.findCharge(reference);
    if (!charge) {
      const reconciled = await reconcileMissingCharge(context);
      if (reconciled.kind === "duplicate") return reconciled;
      chargeAttemptAt = reconciled.chargeAttemptAt;
    }
  }
  if (!charge) {
    charge = await createChargeWithRecovery(context, reference, chargeAttemptAt);
  }
  return { kind: "ready", charge };
}

async function reconcileMissingCharge<T extends CheckoutResult>(
  context: ChargeContext<T>,
): Promise<
  | { kind: "duplicate"; output: T }
  | { kind: "attempt"; chargeAttemptAt: number }
> {
  const { options, idempotency, order, intent } = context;
  // shortcut: an ambiguous card attempt needs provider reconciliation before any new debit.
  if (context.method === "CREDIT_CARD" && options.card) throw new CheckoutPendingError();
  const outcome = await idempotency.runLocked(async (tx) => {
    const current = await idempotency.read(tx);
    if (isFinishedRecord(current)) {
      await options.beforeReplay?.(tx, current.output);
      return { kind: "finished" as const, output: current.output };
    }
    const now = Date.now();
    if (
      !isPendingRecord(current) ||
      current.chargeAttemptAt !== intent.chargeAttemptAt ||
      now - (current.chargeAttemptAt ?? order.createdAt.getTime()) <
        CHECKOUT_RECONCILIATION_WINDOW_MS
    ) {
      throw new CheckoutPendingError();
    }
    if (!await tx.orders.findByIdForUpdate(order.id) ||
        (await tx.transactions.findByOrderId(order.id)).length > 0) {
      throw new CheckoutPendingError();
    }
    await options.beforeChargeRetry?.(tx);
    // A consulta voltou vazia após a janela de conciliação. Apenas quem
    // renova a reserva pode reenviar a criação com a mesma referência.
    await idempotency.save(tx, { ...current, chargeAttemptAt: now });
    return { kind: "attempt" as const, chargeAttemptAt: now };
  });

  if (outcome.kind === "finished") {
    return { kind: "duplicate", output: { ...outcome.output, duplicate: true } };
  }
  return { kind: "attempt", chargeAttemptAt: outcome.chargeAttemptAt };
}

async function createChargeWithRecovery<T extends CheckoutResult>(
  context: ChargeContext<T>,
  reference: ChargeReference,
  chargeAttemptAt: number | undefined,
): Promise<ChargeResult> {
  const { options, order, method, intent } = context;
  try {
    if (options.card && reference.amountCents < options.card.installments) {
      throw new PaymentChargeNotCreatedError("O valor não pode ser dividido nesse número de parcelas.");
    }
    return await options.payments.createCharge({
      ...reference,
      method,
      description: intent.description,
      phone: options.phone,
      cpfCnpj: options.cpfCnpj,
      customerName: options.customerName,
      customerEmail: order.clientEmail?.value,
      ...(options.card ? { card: options.card } : {}),
      idempotencyKey: options.card ? `${order.id}:${chargeAttemptAt}` : order.id,
    });
  } catch (error) {
    if (!(error instanceof PaymentChargeNotCreatedError)) {
      // A resposta pode ter sido perdida após a criação no provedor.
      throw new CheckoutPendingError();
    }
    await markChargeRetryable(context, chargeAttemptAt);
    throw error;
  }
}

async function markChargeRetryable<T extends CheckoutResult>(
  context: ChargeContext<T>,
  chargeAttemptAt: number | undefined,
): Promise<void> {
  const { options, idempotency } = context;
  await idempotency.runLocked(async (tx) => {
    const current = await idempotency.read(tx);
    if (
      !isPendingRecord(current) ||
      current.chargeAttemptAt !== chargeAttemptAt
    ) {
      return;
    }
    const failedOrder = await tx.orders.findByIdForUpdate(current.orderId);
    if (!failedOrder) throw new CheckoutPendingError();
    if ((await tx.transactions.findByOrderId(failedOrder.id)).length > 0) return;
    failedOrder.fail();
    await tx.orders.save(failedOrder);
    await options.afterChargeRejected?.(tx, failedOrder);
    await idempotency.save(tx, { ...current, state: "retryable" });
    await idempotency.removeResource(tx);
  });
}
