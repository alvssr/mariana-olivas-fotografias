import { Transaction } from "@/domain/entities/transaction";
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

export { matchesCheckoutOrder } from "./checkout-order-match";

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

  const prepared = await idempotency.runLocked((tx) =>
    prepareCheckout(tx, options, idempotency, signature),
  );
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

    const transaction = Transaction.create({
      id: options.newTransactionId(),
      orderId: order.id,
      amount: order.total,
      method,
      externalId: charge.externalId,
      createdAt: order.createdAt,
    });
    await tx.transactions.save(transaction);
    await options.beforeFinish?.(tx, order);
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
