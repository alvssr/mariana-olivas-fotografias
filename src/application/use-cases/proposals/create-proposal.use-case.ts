import { Proposal, ProposalItem } from "@/domain/entities/proposal";
import { BusinessRuleError, ValidationError } from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";
import {
  createProposalInputSchema,
  type CreateProposalOutput,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";
import { generateProposalPin } from "./proposal-access";
import { toCreateProposalOutput } from "./proposal-mappers";

const PUBLIC_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PUBLIC_CODE_ATTEMPTS = 5;

/** Código público opaco e não sequencial (ex.: PROP-ABC123). */
export function randomPublicCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `PROP-${Array.from(
    bytes,
    (byte) => PUBLIC_CODE_ALPHABET[byte % PUBLIC_CODE_ALPHABET.length],
  ).join("")}`;
}

export interface CreateProposalDeps {
  unitOfWork: UnitOfWorkPort;
  hasher: HasherPort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

export class CreateProposalUseCase {
  constructor(private readonly deps: CreateProposalDeps) {}

  async execute(rawInput: unknown): Promise<CreateProposalOutput> {
    const input = createProposalInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const id = (this.deps.idFactory ?? (() => generateId("proposal")))();

    const { proposal, pin } = await this.deps.unitOfWork.run(async (tx) => {
      const quote = await tx.quoteRequests.findById(input.quoteRequestId);
      if (!quote) {
        throw new NotFoundError("Solicitação de orçamento");
      }

      const items = input.items.map((item) =>
        ProposalItem.create({
          description: item.description,
          quantity: item.quantity,
          unitPrice: Money.fromCents(item.unitPriceCents),
        }),
      );
      const subtotalCents = items.reduce(
        (total, item) => total + item.subtotal.toCents(),
        0,
      );
      if (input.discountCents > subtotalCents) {
        throw new ValidationError("Desconto não pode exceder o subtotal.");
      }
      const totalCents =
        items.length > 0
          ? subtotalCents - input.discountCents
          : input.totalCents!;

      let publicCode = randomPublicCode();
      for (let attempt = 0; attempt < PUBLIC_CODE_ATTEMPTS; attempt += 1) {
        if (!(await tx.proposals.findByPublicCode(publicCode))) break;
        publicCode = randomPublicCode();
      }
      if (await tx.proposals.findByPublicCode(publicCode)) {
        throw new BusinessRuleError(
          "Não foi possível gerar um código público único.",
        );
      }

      const pin = generateProposalPin();

      const created = Proposal.create({
        id,
        quoteRequestId: quote.id,
        title: input.title,
        total: Money.fromCents(totalCents),
        depositAmount: Money.fromCents(input.depositCents),
        expiresAt: input.expiresAt,
        createdAt: now,
        publicCode,
        pinHash: await this.deps.hasher.hash(pin),
        items,
        discount: Money.fromCents(input.discountCents),
        paymentTerms: input.paymentTerms,
        deadlineDays: input.deadlineDays,
        serviceType: input.serviceType,
        durationMinutes: input.durationMinutes,
        includedPhotos: input.includedPhotos,
        extraPhotoPrice: Money.fromCents(input.extraPhotoPriceCents),
        travelFee: Money.fromCents(input.travelFeeCents),
        scopeNotes: input.scopeNotes,
        paymentCondition: input.paymentCondition,
      });

      quote.linkProposal(created.id);
      await tx.proposals.save(created);
      await tx.quoteRequests.save(quote);
      return { proposal: created, pin };
    });

    this.deps.logger.info(
      "proposal.created",
      sanitizeLogContext({
        proposalId: proposal.id,
        quoteRequestId: proposal.quoteRequestId,
      }),
    );

    return toCreateProposalOutput(proposal, pin);
  }
}
