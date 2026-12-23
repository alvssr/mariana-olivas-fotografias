import { CheckoutPendingError } from "@/application/errors/application-error";
import { resolveCheckoutCharge } from "./checkout-charge";
import {
  isFinishedRecord,
  type CheckoutOptions,
  type CheckoutResult,
} from "./checkout-contracts";
import { fingerprint } from "./checkout-fingerprint";
import { CheckoutIdempotency } from "./checkout-idempotency";
import { prepareCheckout } from "./checkout-preparation";
import { saveCheckoutTransaction } from "./save-checkout-transaction";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { PaymentMethod } from "@/domain/enums/payment-method";

export { matchesCheckoutOrder } from "./checkout-order-match";

/** A temporary failure loading instructions must not undo a created charge. */
export async function readCheckoutPayment(
  gateway: PaymentGatewayPort,
  externalId: string | null | undefined,
  method: PaymentMethod | null | undefined,
) {
  if (externalId && method) return gateway.readPaymentDetails?.(externalId, method).catch(() => undefined);
}

/**
 * Orquestra o checkout idempotente com reserva transacional e conciliação de
 * cobranças ambíguas no gateway (ADR-0007). A chave protege contra duplicidade
 * e o recurso opcional protege direitos exclusivos (ex.: comprovante de download).
 */
export async function runCheckout<T extends CheckoutResult>(
  options: CheckoutOptions<T>,
): Promise<T> {
  const signature = await fingerprint(options.request);
  const resource = options.exclusiveResource
    ? await fingerprint([options.exclusiveResource])
    : undefined;
  const idempotency = new CheckoutIdempotency<T>(
    options.unitOfWork,
    options.scope,
    options.key,
    signature,
    resource,
  );

  let prepared = await idempotency.runLocked((tx) =>
    prepareCheckout(tx, options, idempotency, signature),
  );
  if (typeof prepared === "function") {
    await prepared();
    prepared = await idempotency.runLocked((tx) =>
      prepareCheckout(tx, options, idempotency, signature, true),
    );
    if (typeof prepared === "function") throw new CheckoutPendingError();
  }
  if (prepared.kind === "complete") return prepared.output;

  const { intent, create } = prepared;
  const order =
    prepared.order ??
    (await options.unitOfWork.run((tx) => tx.orders.findById(intent.orderId)));
  const method = order?.paymentMethod;
  if (!order || !method) throw new CheckoutPendingError();

  const resolution = await resolveCheckoutCharge(
    { options, idempotency, order, method, intent },
    create,
  );
  if (resolution.kind === "duplicate") return resolution.output;
  const charge = resolution.charge;

  return idempotency.runLocked(async (tx) => {
    const current = await idempotency.read(tx);
    if (isFinishedRecord(current)) {
      return { ...current.output, duplicate: true };
    }

    const lockedOrder = await tx.orders.findByIdForUpdate(order.id);
    if (!lockedOrder) throw new CheckoutPendingError();
    const transaction = await saveCheckoutTransaction(tx, lockedOrder, charge.externalId, options.newTransactionId);
    await options.beforeFinish?.(tx, lockedOrder);
    return idempotency.finish(
      tx,
      options.parseOutput({
        ...intent.details,
        externalId: charge.externalId,
        checkoutUrl: charge.checkoutUrl,
        transactionId: transaction.id,
        duplicate: false,
      }),
    );
  });
}
