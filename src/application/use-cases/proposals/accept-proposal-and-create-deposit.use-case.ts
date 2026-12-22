import type { QuoteRequest } from "@/domain/entities/quote-request";
import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { Money } from "@/domain/value-objects/money";
import { isWonQuoteStatus, QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { OrderType } from "@/domain/enums/order-type";
import { BusinessRuleError, InvalidStateTransitionError } from "@/domain/errors/domain-error";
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

import { authorizeProposalClient, PROPOSAL_DEPOSIT_RESERVATION, type ProposalAccessDeps } from "./proposal-access";

const SCOPE = "proposal-deposit";

function markLeadWon(quote: QuoteRequest): void {
  if (quote.status === QuoteRequestStatus.NEW) quote.updateStatus(QuoteRequestStatus.IN_REVIEW);
  if (quote.status === QuoteRequestStatus.IN_REVIEW) quote.updateStatus(QuoteRequestStatus.PROPOSAL_SENT);
  quote.updateStatus(QuoteRequestStatus.WON);
}

export interface AcceptProposalDeps extends ProposalAccessDeps {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

export class AcceptProposalAndCreateDepositUseCase {
  constructor(private readonly deps: AcceptProposalDeps) {}

  async execute(rawInput: unknown, pin?: string): Promise<AcceptProposalOutput> {
    const input = acceptProposalInputSchema.parse(rawInput);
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
      beforeRetry: async (tx) => {
        await authorizeProposalClient(await tx.proposals.findById(input.proposalId), pin, this.deps);
      },
      prepare: async (tx) => {
        const proposal = await authorizeProposalClient(
          await tx.proposals.findByIdForUpdate(input.proposalId), pin, this.deps,
        );
        const now = this.deps.now?.() ?? new Date();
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
          discount: Money.zero(),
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
      afterReservation: async (tx) => {
        const proposal = await tx.proposals.findByIdForUpdate(input.proposalId);
        if (!proposal) throw new NotFoundError("Proposta");
        proposal.assertCanAccept(this.deps.now?.() ?? new Date());
        const quote = await tx.quoteRequests.findById(proposal.quoteRequestId);
        if (!quote) throw new NotFoundError("Solicitação de orçamento");
        if (quote.status === QuoteRequestStatus.LOST) {
          throw new InvalidStateTransitionError("QuoteRequest", quote.status, QuoteRequestStatus.WON);
        }
        await tx.idempotency.set(PROPOSAL_DEPOSIT_RESERVATION, proposal.id, true);
      },
      afterChargeRejected: async (tx) => {
        await tx.idempotency.remove(PROPOSAL_DEPOSIT_RESERVATION, input.proposalId);
      },
      beforeFinish: async (tx, order) => {
        const proposal = await tx.proposals.findByIdForUpdate(input.proposalId);
        if (!proposal) throw new NotFoundError("Proposta");
        const quote = await tx.quoteRequests.findById(proposal.quoteRequestId);
        if (!quote) throw new NotFoundError("Solicitação de orçamento");
        proposal.accept(order.createdAt);
        if (!isWonQuoteStatus(quote.status)) {
          markLeadWon(quote);
          await tx.quoteRequests.save(quote);
        }
        await tx.proposals.save(proposal);
        await tx.idempotency.remove(PROPOSAL_DEPOSIT_RESERVATION, proposal.id);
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
