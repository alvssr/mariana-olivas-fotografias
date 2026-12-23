import { installmentQuoteInputSchema, installmentQuoteOutputSchema, type CardCheckout } from "@/application/dtos/checkout-payment";
import { ApplicationError } from "@/application/errors/application-error";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import { Money } from "@/domain/value-objects/money";

export interface InstallmentQuote {
  baseCents: number;
  totalCents: number;
}

export class QuoteInstallmentUseCase {
  constructor(private readonly deps: { payments: PaymentGatewayPort }) {}

  async execute(rawInput: unknown) {
    const input = installmentQuoteInputSchema.parse(rawInput);
    const totalCents = await this.fetchTotal(input.baseCents, input.installments);
    return installmentQuoteOutputSchema.parse({ ...input, totalCents });
  }

  /** External gateway call. Call outside DB transactions/locks. */
  async quote(base: Money, card?: CardCheckout): Promise<InstallmentQuote | undefined> {
    if (!card || card.installments === 1) return undefined;
    const baseCents = base.toCents();
    const totalCents = await this.fetchTotal(baseCents, card.installments);
    if (totalCents !== card.installmentTotalCents) {
      throw new ApplicationError("O total do parcelamento mudou. Confira o novo valor antes de pagar.", "INSTALLMENT_QUOTE_CHANGED");
    }
    return { baseCents, totalCents };
  }

  /** Revalidates the quote against server-computed base without another external call. */
  feeFor(base: Money, card?: CardCheckout, quote?: InstallmentQuote): Money {
    if (!card || card.installments === 1) return Money.zero();
    if (!quote || quote.baseCents !== base.toCents() || quote.totalCents !== card.installmentTotalCents) {
      throw new ApplicationError("O total do parcelamento mudou. Confira o novo valor antes de pagar.", "INSTALLMENT_QUOTE_CHANGED");
    }
    return Money.fromCents(quote.totalCents - quote.baseCents);
  }

  private async fetchTotal(baseCents: number, installments: number): Promise<number> {
    if (baseCents < installments) {
      throw new ApplicationError("O valor é insuficiente para esse número de parcelas.", "INSTALLMENT_UNAVAILABLE");
    }
    const totalCents = await this.deps.payments.quoteInstallmentTotal?.(baseCents, installments).catch(() => undefined);
    const quote = installmentQuoteOutputSchema.safeParse({ baseCents, installments, totalCents });
    if (!quote.success || quote.data.totalCents < baseCents) {
      throw new ApplicationError("Não foi possível simular o parcelamento agora. Tente novamente ou escolha outra forma de pagamento.", "INSTALLMENT_UNAVAILABLE");
    }
    return quote.data.totalCents;
  }
}
