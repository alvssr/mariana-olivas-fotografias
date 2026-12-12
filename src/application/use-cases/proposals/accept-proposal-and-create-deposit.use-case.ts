import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { Transaction } from "@/domain/entities/transaction";
import { OrderType } from "@/domain/enums/order-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import {
  acceptProposalInputSchema,
  acceptProposalOutputSchema,
  type AcceptProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { IdempotencyStorePort } from "@/application/ports/idempotency-store.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";

const SCOPE = "proposal-deposit";

export interface AcceptProposalDeps {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  idempotency: IdempotencyStorePort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

export class AcceptProposalAndCreateDepositUseCase {
  constructor(private readonly deps: AcceptProposalDeps) {}

  async execute(rawInput: unknown): Promise<AcceptProposalOutput> {
    const input = acceptProposalInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const idFactory = this.deps.idFactory ?? generateId;

    const cached = await this.deps.idempotency.get<AcceptProposalOutput>(
      SCOPE,
      input.idempotencyKey,
    );
    if (cached) {
      return acceptProposalOutputSchema.parse({ ...cached, duplicate: true });
    }

    const result = await this.deps.unitOfWork.run(async (tx) => {
      const proposal = await tx.proposals.findById(input.proposalId);
      if (!proposal) {
        throw new NotFoundError("Proposta");
      }
      if (!proposal.depositAmount.isPositive()) {
        throw new BusinessRuleError(
          "Proposta sem sinal não gera cobrança de depósito.",
        );
      }

      proposal.accept(now);

      const orderId = idFactory("order");
      const order = Order.create({
        id: orderId,
        type: OrderType.PACKAGE,
        items: [
          OrderItem.create({
            id: idFactory("item"),
            description: `Sinal — ${proposal.title}`,
            unitPrice: proposal.depositAmount,
            quantity: 1,
          }),
        ],
        clientEmail: input.customerEmail
          ? Email.create(input.customerEmail)
          : undefined,
        createdAt: now,
      });
      order.requestPayment(input.paymentMethod);
      await tx.orders.save(order);

      const charge = await this.deps.payments.createCharge({
        orderId,
        amountCents: proposal.depositAmount.toCents(),
        method: input.paymentMethod,
        description: `Sinal da proposta ${proposal.id}`,
        customerEmail: input.customerEmail,
        idempotencyKey: input.idempotencyKey,
      });

      const transaction = Transaction.create({
        id: idFactory("transaction"),
        orderId,
        amount: proposal.depositAmount,
        method: input.paymentMethod,
        externalId: charge.externalId,
        createdAt: now,
      });
      await tx.transactions.save(transaction);
      await tx.proposals.save(proposal);

      return acceptProposalOutputSchema.parse({
        proposalId: proposal.id,
        proposalStatus: proposal.status,
        orderId,
        transactionId: transaction.id,
        externalId: charge.externalId,
        amountCents: proposal.depositAmount.toCents(),
        checkoutUrl: charge.checkoutUrl,
        duplicate: false,
      });
    });

    await this.deps.idempotency.set(SCOPE, input.idempotencyKey, result);
    this.deps.logger.info(
      "proposal.deposit.created",
      sanitizeLogContext({
        proposalId: result.proposalId,
        orderId: result.orderId,
      }),
    );

    return result;
  }
}
