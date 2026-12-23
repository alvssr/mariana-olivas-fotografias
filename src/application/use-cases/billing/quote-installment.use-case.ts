import { installmentQuoteInputSchema, installmentQuoteOutputSchema, type CardCheckout } from "@/application/dtos/checkout-payment";
import { ApplicationError } from "@/application/errors/application-error";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import { Money } from "@/domain/value-objects/money";

export class QuoteInstallmentUseCase {
  constructor(private readonly deps: { payments: PaymentGatewayPort }) {}

  async execute(rawInput: unknown) {
    const input = installmentQuoteInputSchema.parse(rawInput);
    if (input.baseCents < input.installments) {
      throw new ApplicationError("O valor é insuficiente para esse número de parcelas.", "INSTALLMENT_UNAVAILABLE");
    }
    const totalCents = await this.deps.payments.quoteInstallmentTotal?.(input.baseCents, input.installments).catch(() => undefined);
    const quote = installmentQuoteOutputSchema.safeParse({ ...input, totalCents });
    if (!quote.success || quote.data.totalCents < input.baseCents) {
      throw new ApplicationError("Não foi possível simular o parcelamento agora. Tente novamente ou escolha outra forma de pagamento.", "INSTALLMENT_UNAVAILABLE");
    }
    return quote.data;
  }

  /** Compare the amount the customer saw with a fresh quote of the server-priced order. */
  async feeFor(base: Money, card?: CardCheckout): Promise<Money> {
    if (!card || card.installments === 1) return Money.zero();
    const quote = await this.execute({ baseCents: base.toCents(), installments: card.installments });
    if (quote.totalCents !== card.installmentTotalCents) {
      throw new ApplicationError("O total do parcelamento mudou. Confira o novo valor antes de pagar.", "INSTALLMENT_QUOTE_CHANGED");
    }
    return Money.fromCents(quote.totalCents - quote.baseCents);
  }
}
