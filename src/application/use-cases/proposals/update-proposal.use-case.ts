import { ProposalItem } from "@/domain/entities/proposal";
import { Money } from "@/domain/value-objects/money";
import {
  updateProposalInputSchema,
  type AdminProposal,
} from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { toAdminProposal } from "./proposal-mappers";

export interface UpdateProposalDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
}

export class UpdateProposalUseCase {
  constructor(private readonly deps: UpdateProposalDeps) {}

  async execute(rawInput: unknown): Promise<AdminProposal> {
    const input = updateProposalInputSchema.parse(rawInput);
    const proposal = await this.deps.unitOfWork.run(async (tx) => {
      const current = await tx.proposals.findByIdForUpdate(input.proposalId);
      if (!current) throw new NotFoundError("Proposta");

      current.updatePlan({
        title: input.title,
        items: input.items?.map((item) =>
          ProposalItem.create({
            description: item.description,
            quantity: item.quantity,
            unitPrice: Money.fromCents(item.unitPriceCents),
          }),
        ),
        discount:
          input.discountCents !== undefined
            ? Money.fromCents(input.discountCents)
            : undefined,
        total:
          input.totalCents !== undefined
            ? Money.fromCents(input.totalCents)
            : undefined,
        depositAmount:
          input.depositCents !== undefined
            ? Money.fromCents(input.depositCents)
            : undefined,
        paymentTerms: input.paymentTerms,
        deadlineDays: input.deadlineDays,
        expiresAt: input.expiresAt,
        serviceType: input.serviceType,
        durationMinutes: input.durationMinutes,
        includedPhotos: input.includedPhotos,
        extraPhotoPrice:
          input.extraPhotoPriceCents !== undefined
            ? Money.fromCents(input.extraPhotoPriceCents)
            : undefined,
        travelFee:
          input.travelFeeCents !== undefined
            ? Money.fromCents(input.travelFeeCents)
            : undefined,
        scopeNotes: input.scopeNotes,
        serviceDetails: input.serviceDetails,
        extraHourPrice:
          input.extraHourPriceCents == null
            ? input.extraHourPriceCents
            : Money.fromCents(input.extraHourPriceCents),
        paymentCondition: input.paymentCondition,
      });
      await tx.proposals.save(current);
      return current;
    });

    this.deps.logger.info(
      "proposal.updated",
      sanitizeLogContext({ proposalId: proposal.id }),
    );
    return toAdminProposal(proposal);
  }
}
