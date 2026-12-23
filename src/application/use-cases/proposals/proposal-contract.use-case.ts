import { idSchema } from "@/application/dtos/common";
import { saveContractSchema } from "@/application/dtos/proposals";
import { NotFoundError } from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { ProposalRepository } from "@/application/ports/proposal.repository";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { BusinessRuleError } from "@/domain/errors/domain-error";

interface ContractSources {
  proposals: ProposalRepository;
  quoteRequests: QuoteRequestRepository;
}

export class ProposalContractUseCase {
  constructor(private readonly deps: ContractSources & {
    galleries: GalleryRepository;
    unitOfWork: UnitOfWorkPort;
  }) {}

  private async load(sources: ContractSources, id: string, lock?: "for-update") {
    const proposal = await sources.proposals.findById(id);
    if (!proposal) throw new NotFoundError("Proposta");
    if (proposal.status !== ProposalStatus.ACCEPTED) {
      throw new BusinessRuleError("O contrato só está disponível após o aceite da proposta.");
    }

    const quote = await sources.quoteRequests.findById(proposal.quoteRequestId, lock);
    if (!quote || quote.isAnonymized) throw new NotFoundError("Contrato");
    return { proposal, quote };
  }

  async get(rawId: unknown) {
    const { proposal, quote } = await this.load(this.deps, idSchema.parse(rawId));
    // shortcut: event context and album follow the lead; capture them on acceptance if contracts need a historical copy of lead data.
    const galleryId = quote.linkedGalleryId;
    const [savedClauses, gallery] = await Promise.all([
      this.deps.proposals.findContractClauses(proposal.id),
      galleryId ? this.deps.galleries.findById(galleryId) : null,
    ]);
    const details = proposal.serviceDetails;
    const defaultClauses = [
      `1. Objeto. A contratada prestará os serviços fotográficos descritos neste documento.${details?.includedScope ? ` ${details.includedScope}` : ""}`,
      `2. Pagamento. Aplicam-se os valores e as condições da proposta aceita.`,
      `3. Entrega. A entrega seguirá o escopo e os prazos acordados na proposta.`,
      `4. Reagendamento. ${details?.reschedulingTerms || "Eventuais alterações da data devem ser acordadas entre as partes por escrito."}`,
      `5. Uso de imagem. ${details?.usageTerms || "A divulgação das imagens pelo estúdio depende de autorização da pessoa retratada."}`,
    ].join("\n\n");

    return {
      proposalId: proposal.id,
      protocol: quote.id,
      publicCode: proposal.publicCode,
      clientName: quote.clientName,
      clientPhone: quote.phone.toE164(),
      eventType: quote.eventType,
      eventDate: quote.eventDate.toISOString(),
      eventTime: details ? details.eventTime : quote.eventTime,
      location: details?.eventLocation ?? quote.location,
      packageTitle: proposal.title,
      packageItems: proposal.items.map(({ quantity, description }) => `${quantity} × ${description}`),
      scopeNotes: proposal.scopeNotes,
      excludedScope: details?.excludedScope,
      previewBusinessDays: details?.previewBusinessDays,
      finalDeliveryBusinessDays: details?.finalDeliveryBusinessDays,
      deadlineDays: proposal.deadlineDays,
      totalCents: proposal.total.toCents(),
      depositCents: proposal.depositAmount.toCents(),
      balanceCents: proposal.total.subtract(proposal.depositAmount).toCents(),
      paymentTerms: proposal.paymentTerms,
      paymentCondition: proposal.paymentCondition,
      balanceTerms: details?.balanceTerms,
      albumTitle: gallery?.title ?? null,
      clauses: savedClauses ?? defaultClauses,
    };
  }

  async save(rawInput: unknown) {
    const { proposalId, clauses } = saveContractSchema.parse(rawInput);
    await this.deps.unitOfWork.run(async (tx) => {
      await this.load(tx, proposalId, "for-update");
      await tx.proposals.saveContractClauses(proposalId, clauses);
    });
    return { clauses };
  }
}

export type ProposalContract = Awaited<ReturnType<ProposalContractUseCase["get"]>>;
