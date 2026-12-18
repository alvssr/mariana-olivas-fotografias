import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { OrderType } from "@/domain/enums/order-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import {
  acceptProposalInputSchema,
  acceptProposalOutputSchema,
  type AcceptProposalOutput,
} from "@/application/dtos/proposals";
import { IdempotencyConflictError, NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";
import { runCheckout } from "../billing/run-checkout";

const SCOPE = "proposal-deposit";

export interface AcceptProposalDeps {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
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

    const customerEmail = input.customerEmail ? Email.create(input.customerEmail) : undefined;
    const result = await runCheckout<AcceptProposalOutput>({
      ...this.deps,
      scope: SCOPE,
      key: input.idempotencyKey,
      paymentMethod: input.paymentMethod,
      request: [input.proposalId, customerEmail?.value],
      exclusiveResource: input.proposalId,
      parseOutput: (value) => acceptProposalOutputSchema.parse(value),
      newTransactionId: () => idFactory("transaction"),
      prepare: async (tx) => {
        const proposal = await tx.proposals.findById(input.proposalId);
        if (!proposal) {
          throw new NotFoundError("Proposta");
        }
        if (!proposal.depositAmount.isPositive()) {
          throw new BusinessRuleError(
            "Proposta sem sinal não gera cobrança de depósito.",
          );
        }

        proposal.assertCanAccept(now);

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
          clientEmail: customerEmail,
          createdAt: now,
        });
        order.requestPayment(input.paymentMethod);
        return {
          order,
          description: `Sinal da proposta ${proposal.id}`,
          details: {
            proposalId: proposal.id,
            proposalStatus: ProposalStatus.ACCEPTED,
            orderId,
            amountCents: proposal.depositAmount.toCents(),
          },
        };
      },
      beforeFinish: async (tx, order) => {
        const proposal = await tx.proposals.findById(input.proposalId);
        if (!proposal) throw new NotFoundError("Proposta");
        proposal.accept(order.createdAt);
        await tx.proposals.save(proposal);
      },
      replayLegacy: async (tx, value) => {
        const output = acceptProposalOutputSchema.parse(value);
        const order = await tx.orders.findById(output.orderId);
        if (output.proposalId !== input.proposalId || !order ||
          order.paymentMethod !== input.paymentMethod || order.clientEmail?.value !== customerEmail?.value) {
          throw new IdempotencyConflictError();
        }
        return output;
      },
    });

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
