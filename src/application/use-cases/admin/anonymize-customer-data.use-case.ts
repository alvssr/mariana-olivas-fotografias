import { Email } from "@/domain/value-objects/email";
import { Phone } from "@/domain/value-objects/phone";
import type { QuoteRequest } from "@/domain/entities/quote-request";
import {
  anonymizeCustomerDataInputSchema,
  anonymizeCustomerDataOutputSchema,
  type AnonymizeCustomerDataOutput,
} from "@/application/dtos/admin";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";

const ANONYMOUS_PHONE = "11900000000";

export interface AnonymizeCustomerDataDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  idFactory?: () => string;
}

export class AnonymizeCustomerDataUseCase {
  constructor(private readonly deps: AnonymizeCustomerDataDeps) {}

  async execute(rawInput: unknown): Promise<AnonymizeCustomerDataOutput> {
    const input = anonymizeCustomerDataInputSchema.parse(rawInput);
    const idFactory = this.deps.idFactory ?? generateId;

    const result = await this.deps.unitOfWork.run(async (tx) => {
      const quotes = new Map<string, QuoteRequest>();

      if (input.quoteRequestId) {
        const quote = await tx.quoteRequests.findById(input.quoteRequestId);
        if (!quote) {
          throw new NotFoundError("Solicitação de orçamento");
        }
        quotes.set(quote.id, quote);
      }

      const emails = new Set<string>();
      if (input.email) {
        emails.add(Email.create(input.email).value);
      }
      for (const quote of quotes.values()) {
        // Mantém o endereço persistido (inclusive legado) para buscar registros relacionados.
        emails.add(quote.email.value);
      }

      for (const email of emails) {
        const found = await tx.quoteRequests.findByEmail(email);
        for (const quote of found) {
          quotes.set(quote.id, quote);
        }
      }

      const anonymousPhone = Phone.create(ANONYMOUS_PHONE);
      let anonymizedQuotes = 0;
      for (const quoteId of [...quotes.keys()].sort()) {
        const quote = await tx.quoteRequests.findById(quoteId, "for-update");
        if (!quote) continue;
        const anonymousEmail = Email.create(
          `anonimizado+${idFactory("anon")}@example.invalid`,
        );
        quote.anonymize(anonymousEmail, anonymousPhone);
        await tx.quoteRequests.save(quote);
        await tx.proposals.deleteContractsByQuoteRequestId(quote.id);
        anonymizedQuotes += 1;
      }

      let anonymizedOrders = 0;
      for (const email of emails) {
        const orders = await tx.orders.findByClientEmail(email);
        for (const order of orders) {
          order.anonymizeClient();
          await tx.orders.save(order);
          anonymizedOrders += 1;
        }
      }

      return anonymizeCustomerDataOutputSchema.parse({
        anonymizedQuoteRequests: anonymizedQuotes,
        anonymizedOrders,
      });
    });

    this.deps.logger.info(
      "admin.customer-data.anonymized",
      sanitizeLogContext({ result }),
    );

    return result;
  }
}
