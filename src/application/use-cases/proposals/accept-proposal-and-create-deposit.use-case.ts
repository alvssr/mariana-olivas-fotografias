import type { QuoteRequest } from "@/domain/entities/quote-request";
import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { Money } from "@/domain/value-objects/money";
import { isWonQuoteStatus, QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { OrderType } from "@/domain/enums/order-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { Phone } from "@/domain/value-objects/phone";
import { BusinessRuleError, InvalidStateTransitionError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import {
  acceptProposalInputSchema,
  acceptProposalOutputSchema,
  proposalDepositInputSchema,
  proposalDepositOutputSchema,
  type AcceptProposalOutput,
} from "@/application/dtos/proposals";
import { IdempotencyConflictError, NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";
import { readCheckoutPayment, runCheckout } from "../billing/run-checkout";
import { isFinishedRecord, type StoredCheckout } from "../billing/checkout-contracts";
import { fingerprint } from "../billing/checkout-fingerprint";
import { QuoteInstallmentUseCase, type InstallmentQuote } from "../billing/quote-installment.use-case";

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

  async execute(rawInput: unknown, pin?: string, remoteIp?: string): Promise<AcceptProposalOutput> {
    const input = acceptProposalInputSchema.parse(rawInput);
    if (input.card && !remoteIp) throw new BusinessRuleError("Cartão indisponível. Escolha Pix ou boleto.");
    const method = PaymentMethod[input.paymentMethod];
    const phone = input.phone ? Phone.create(input.phone).value : undefined;
    const idFactory = this.deps.idFactory ?? generateId;

    const customerEmail = input.customerEmail ? Email.create(input.customerEmail) : undefined;
    const quoteInstallments = new QuoteInstallmentUseCase(this.deps);
    let installmentQuote: InstallmentQuote | undefined;
    const result = await runCheckout<AcceptProposalOutput>({
      ...this.deps,
      scope: SCOPE,
      key: input.idempotencyKey,
      paymentMethod: method,
      phone, cpfCnpj: input.cpfCnpj, customerName: input.customerName,
      card: input.card && remoteIp ? { ...input.card, remoteIp } : undefined,
      request: [input.proposalId, customerEmail?.value, ...(input.customerName || method !== PaymentMethod.PIX
        ? [method, input.customerName, phone, input.cpfCnpj, input.card?.installments, input.card?.installmentTotalCents] : [])],
      exclusiveResource: input.proposalId,
      parseOutput: (value) => acceptProposalOutputSchema.parse(value),
      newTransactionId: () => idFactory("transaction"),
      beforeNewCheckout: input.card && input.card.installments > 1 ? async (tx) => {
        const proposal = await authorizeProposalClient(await tx.proposals.findById(input.proposalId), pin, this.deps);
        proposal.assertCanAccept(this.deps.now?.() ?? new Date());
        if (!proposal.depositAmount.isPositive()) {
          throw new BusinessRuleError("Proposta sem sinal não gera cobrança de depósito.");
        }
        return async () => { installmentQuote = await quoteInstallments.quote(proposal.depositAmount, input.card); };
      } : undefined,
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
        const fee = quoteInstallments.feeFor(proposal.depositAmount, input.card, installmentQuote);
        const items = [OrderItem.create({
          id: idFactory("item"), description: `Sinal — ${proposal.title}`,
          unitPrice: proposal.depositAmount, quantity: 1,
        })];
        if (fee.isPositive()) items.push(OrderItem.create({
          id: idFactory("item"), description: "Taxa de parcelamento", unitPrice: fee, quantity: 1,
        }));
        const order = Order.create({
          id: orderId,
          type: OrderType.PACKAGE,
          discount: Money.zero(),
          items,
          clientEmail: customerEmail,
          createdAt: now,
        });
        order.requestPayment(method);
        return {
          order,
          description: `Sinal da proposta ${proposal.id}`,
          details: {
            proposalId: proposal.id,
            proposalStatus: ProposalStatus.ACCEPTED,
            orderId,
            amountCents: order.total.toCents(),
            installmentFeeCents: fee.isPositive() ? fee.toCents() : undefined,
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

    const payment = await readCheckoutPayment(this.deps.payments, result.externalId, method);
    return acceptProposalOutputSchema.parse({ ...result, payment });
  }

  /** Recover an existing deposit using the same PIN as the proposal. */
  async recover(rawInput: unknown, pin?: string) {
    const { proposalId, includePayment } = proposalDepositInputSchema.parse(rawInput);
    const resource = await fingerprint([proposalId]);
    const current = await this.deps.unitOfWork.run(async (tx) => {
      await authorizeProposalClient(await tx.proposals.findById(proposalId), pin, this.deps);
      const owner = await tx.idempotency.get<{ key: string }>(`${SCOPE}:resource`, resource);
      const record = owner && await tx.idempotency.get<StoredCheckout<AcceptProposalOutput>>(SCOPE, owner.key);
      if (!isFinishedRecord(record) || record.output.proposalId !== proposalId) throw new NotFoundError("Sinal da proposta");
      const order = await tx.orders.findById(record.output.orderId);
      if (!order) throw new NotFoundError("Sinal da proposta");
      return { order, externalId: record.output.externalId };
    });
    const { order } = current;
    const pending = order.status === OrderStatus.AWAITING_PAYMENT || order.status === OrderStatus.PENDING;
    return proposalDepositOutputSchema.parse({
      status: pending ? "PENDING" : order.isPaid && !order.isDisputed ? "PAID" : "UNAVAILABLE",
      payment: includePayment && pending
        ? await readCheckoutPayment(this.deps.payments, current.externalId, order.paymentMethod) : undefined,
    });
  }
}
