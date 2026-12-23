import { and, asc, desc, eq, gt, inArray, or, sql } from "drizzle-orm";
import type { PortfolioCollection } from "@/domain/entities/portfolio-collection";
import type { PortfolioItem } from "@/domain/entities/portfolio-item";
import type { Proposal } from "@/domain/entities/proposal";
import type { QuoteRequest } from "@/domain/entities/quote-request";
import type { Testimonial } from "@/domain/entities/testimonial";
import { Email } from "@/domain/value-objects/email";
import type {
  PortfolioListOptions,
  PortfolioPage,
  PortfolioRepository,
} from "@/application/ports/portfolio.repository";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type { TestimonialRepository } from "@/application/ports/testimonial.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { ProposalRepository } from "@/application/ports/proposal.repository";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";
import type { Database } from "../database";
import {
  portfolioCollectionFromRow,
  portfolioCollectionToRow,
  portfolioItemFromRow,
  portfolioItemToRow,
  proposalFromRow,
  proposalToRow,
  quoteRequestFromRow,
  quoteRequestToRow,
  testimonialFromRow,
  testimonialToRow,
} from "../mappers";
import {
  portfolioCollections,
  portfolioItems,
  proposalContracts,
  proposals,
  quoteRequests,
  testimonials,
  type QuoteRequestRow,
} from "../schema";

export class DrizzleQuoteRequestRepository implements QuoteRequestRepository {
  constructor(
    private readonly db: Database,
    private readonly logger?: Pick<LoggerPort, "warn">,
  ) {}

  async findById(id: string, lock?: "for-update"): Promise<QuoteRequest | null> {
    const query = this.db
      .select()
      .from(quoteRequests)
      .where(eq(quoteRequests.id, id))
      .limit(1);
    const [row] = await (lock ? query.for("update") : query);
    return row ? this.mapRow(row) : null;
  }

  async saveGalleryLink(quote: QuoteRequest): Promise<void> {
    await this.db.update(quoteRequests)
      .set({ linkedGalleryId: quote.linkedGalleryId })
      .where(eq(quoteRequests.id, quote.id));
  }

  async findByEmail(email: string): Promise<QuoteRequest[]> {
    const normalized = Email.reconstitute(email).value;
    const rows = await this.db
      .select()
      .from(quoteRequests)
      .where(eq(quoteRequests.email, normalized))
      .orderBy(asc(quoteRequests.createdAt));
    return rows.map((row) => this.mapRow(row));
  }

  async listAll(): Promise<QuoteRequest[]> {
    const rows = await this.db
      .select()
      .from(quoteRequests)
      .orderBy(desc(quoteRequests.createdAt), asc(quoteRequests.id));
    return rows.map((row) => this.mapRow(row));
  }

  private mapRow(row: QuoteRequestRow): QuoteRequest {
    return quoteRequestFromRow(row, {
      onLegacyEmail: ({ quoteRequestId }) => {
        this.logger?.warn(
          "crm.quote-request.legacy-email",
          sanitizeLogContext({ quoteRequestId }),
        );
      },
    });
  }

  async save(quoteRequest: QuoteRequest): Promise<void> {
    const row = quoteRequestToRow(quoteRequest);
    await this.db
      .insert(quoteRequests)
      .values(row)
      .onConflictDoUpdate({
        target: quoteRequests.id,
        set: {
          clientName: row.clientName,
          email: row.email,
          phone: row.phone,
          eventType: row.eventType,
          eventDate: row.eventDate,
          eventTime: row.eventTime,
          location: row.location,
          message: row.message,
          status: row.status,
          linkedProposalId: row.linkedProposalId,
          createdAt: row.createdAt,
        },
      });
  }
}

export class DrizzleProposalRepository implements ProposalRepository {
  constructor(private readonly db: Database) {}

  async findContractClauses(proposalId: string): Promise<string | null> {
    const [row] = await this.db.select({ clauses: proposalContracts.clauses })
      .from(proposalContracts).where(eq(proposalContracts.proposalId, proposalId));
    return row?.clauses ?? null;
  }

  async saveContractClauses(proposalId: string, clauses: string): Promise<void> {
    // shortcut: the latest save wins; add revision checks if multiple editors need to coordinate.
    await this.db.insert(proposalContracts).values({ proposalId, clauses })
      .onConflictDoUpdate({ target: proposalContracts.proposalId, set: { clauses } });
  }

  async deleteContractsByQuoteRequestId(quoteRequestId: string): Promise<void> {
    await this.db.delete(proposalContracts).where(inArray(
      proposalContracts.proposalId,
      this.db.select({ id: proposals.id }).from(proposals).where(eq(proposals.quoteRequestId, quoteRequestId)),
    ));
  }

  findById(id: string): Promise<Proposal | null> {
    return this.findOne(id, false);
  }

  findByIdForUpdate(id: string): Promise<Proposal | null> {
    return this.findOne(id, true);
  }

  private async findOne(id: string, lock: boolean): Promise<Proposal | null> {
    const query = this.db.select().from(proposals).where(eq(proposals.id, id)).limit(1);
    const [row] = await (lock ? query.for("update") : query);
    return row ? proposalFromRow(row) : null;
  }

  async findByPublicCode(publicCode: string): Promise<Proposal | null> {
    const [row] = await this.db
      .select()
      .from(proposals)
      .where(eq(proposals.publicCode, publicCode.trim().toUpperCase()))
      .limit(1);
    return row ? proposalFromRow(row) : null;
  }

  async findByQuoteRequestId(quoteRequestId: string): Promise<Proposal[]> {
    const rows = await this.db
      .select()
      .from(proposals)
      .where(eq(proposals.quoteRequestId, quoteRequestId))
      .orderBy(asc(proposals.createdAt));
    return rows.map(proposalFromRow);
  }

  async listAll(): Promise<Proposal[]> {
    const rows = await this.db
      .select()
      .from(proposals)
      .orderBy(desc(proposals.createdAt), asc(proposals.id));
    return rows.map(proposalFromRow);
  }

  async save(proposal: Proposal): Promise<void> {
    const row = proposalToRow(proposal);
    await this.db
      .insert(proposals)
      .values(row)
      .onConflictDoUpdate({
        target: proposals.id,
        set: {
          quoteRequestId: row.quoteRequestId,
          title: row.title,
          totalCents: row.totalCents,
          depositCents: row.depositCents,
          expiresAt: row.expiresAt,
          status: row.status,
          publicCode: row.publicCode,
          pinHash: row.pinHash,
          items: row.items,
          discountCents: row.discountCents,
          paymentTerms: row.paymentTerms,
          deadlineDays: row.deadlineDays,
          serviceType: row.serviceType,
          durationMinutes: row.durationMinutes,
          includedPhotos: row.includedPhotos,
          extraPhotoPriceCents: row.extraPhotoPriceCents,
          travelFeeCents: row.travelFeeCents,
          scopeNotes: row.scopeNotes,
          serviceDetails: row.serviceDetails,
          extraHourPriceCents: row.extraHourPriceCents,
          paymentCondition: row.paymentCondition,
          counterProposalMessage: row.counterProposalMessage,
          counterProposedAt: row.counterProposedAt,
          createdAt: row.createdAt,
          sentAt: row.sentAt,
          acceptedAt: row.acceptedAt,
          declinedAt: row.declinedAt,
        },
      });
  }
}

export class DrizzlePortfolioRepository implements PortfolioRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<PortfolioItem | null> {
    const [row] = await this.db
      .select()
      .from(portfolioItems)
      .where(eq(portfolioItems.id, id))
      .limit(1);
    return row ? portfolioItemFromRow(row) : null;
  }

  async listPublished(options: PortfolioListOptions): Promise<PortfolioPage> {
    const conditions = [eq(portfolioItems.published, true)];
    if (options.category) {
      conditions.push(eq(portfolioItems.category, options.category));
    }
    if (options.collectionId) {
      conditions.push(eq(portfolioItems.collectionId, options.collectionId));
    }
    if (options.cursor) {
      const [cursor] = await this.db
        .select({ id: portfolioItems.id, createdAt: sql<string>`${portfolioItems.createdAt}::text` })
        .from(portfolioItems)
        .where(eq(portfolioItems.id, options.cursor))
        .limit(1);
      if (cursor) {
        // Preserva a precisão do PostgreSQL no cursor, inclusive submilissegundos.
        const cursorCreatedAt = sql`${cursor.createdAt}::timestamptz`;
        conditions.push(
          or(
            gt(portfolioItems.createdAt, cursorCreatedAt),
            and(eq(portfolioItems.createdAt, cursorCreatedAt), gt(portfolioItems.id, cursor.id)),
          )!,
        );
      }
    }

    const rows = await this.db
      .select()
      .from(portfolioItems)
      .where(and(...conditions))
      .orderBy(asc(portfolioItems.createdAt), asc(portfolioItems.id))
      .limit(options.limit + 1);

    const hasMore = rows.length > options.limit;
    const page = rows.slice(0, options.limit);
    return {
      items: page.map(portfolioItemFromRow),
      nextCursor: hasMore ? page[page.length - 1]!.id : null,
    };
  }

  async listAll(): Promise<PortfolioItem[]> {
    const rows = await this.db
      .select()
      .from(portfolioItems)
      .orderBy(
        asc(portfolioItems.sortOrder),
        desc(portfolioItems.createdAt),
        asc(portfolioItems.id),
      );
    return rows.map(portfolioItemFromRow);
  }

  async countPublishedByCollection(collectionId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(portfolioItems)
      .where(
        and(
          eq(portfolioItems.published, true),
          eq(portfolioItems.collectionId, collectionId),
        ),
      );
    return row?.total ?? 0;
  }

  async detachCollection(collectionId: string): Promise<void> {
    await this.db
      .update(portfolioItems)
      .set({ collectionId: null })
      .where(eq(portfolioItems.collectionId, collectionId));
  }

  async save(item: PortfolioItem): Promise<void> {
    const row = portfolioItemToRow(item);
    await this.db
      .insert(portfolioItems)
      .values(row)
      .onConflictDoUpdate({
        target: portfolioItems.id,
        set: {
          title: row.title,
          category: row.category,
          imageUrl: row.imageUrl,
          images: row.images,
          collectionId: row.collectionId,
          description: row.description,
          featured: row.featured,
          published: row.published,
          sortOrder: row.sortOrder,
          createdAt: row.createdAt,
        },
      });
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(portfolioItems).where(eq(portfolioItems.id, id));
  }
}

export class DrizzlePortfolioCollectionRepository
  implements PortfolioCollectionRepository
{
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<PortfolioCollection | null> {
    const [row] = await this.db
      .select()
      .from(portfolioCollections)
      .where(eq(portfolioCollections.id, id))
      .limit(1);
    return row ? portfolioCollectionFromRow(row) : null;
  }

  async listAll(): Promise<PortfolioCollection[]> {
    const rows = await this.db
      .select()
      .from(portfolioCollections)
      .orderBy(
        asc(portfolioCollections.sortOrder),
        desc(portfolioCollections.createdAt),
        asc(portfolioCollections.id),
      );
    return rows.map(portfolioCollectionFromRow);
  }

  async listPublished(): Promise<PortfolioCollection[]> {
    const rows = await this.db
      .select()
      .from(portfolioCollections)
      .where(eq(portfolioCollections.published, true))
      .orderBy(
        asc(portfolioCollections.sortOrder),
        desc(portfolioCollections.createdAt),
        asc(portfolioCollections.id),
      );
    return rows.map(portfolioCollectionFromRow);
  }

  async save(collection: PortfolioCollection): Promise<void> {
    const row = portfolioCollectionToRow(collection);
    await this.db
      .insert(portfolioCollections)
      .values(row)
      .onConflictDoUpdate({
        target: portfolioCollections.id,
        set: {
          name: row.name,
          description: row.description,
          coverImageUrl: row.coverImageUrl,
          sortOrder: row.sortOrder,
          published: row.published,
          createdAt: row.createdAt,
        },
      });
  }

  async delete(id: string): Promise<void> {
    await this.db
      .delete(portfolioCollections)
      .where(eq(portfolioCollections.id, id));
  }
}

export class DrizzleTestimonialRepository implements TestimonialRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<Testimonial | null> {
    const [row] = await this.db
      .select()
      .from(testimonials)
      .where(eq(testimonials.id, id))
      .limit(1);
    return row ? testimonialFromRow(row) : null;
  }

  async listAll(): Promise<Testimonial[]> {
    const rows = await this.db
      .select()
      .from(testimonials)
      .orderBy(
        asc(testimonials.sortOrder),
        desc(testimonials.createdAt),
        asc(testimonials.id),
      );
    return rows.map(testimonialFromRow);
  }

  async listPublished(): Promise<Testimonial[]> {
    const rows = await this.db
      .select()
      .from(testimonials)
      .where(eq(testimonials.published, true))
      .orderBy(
        asc(testimonials.sortOrder),
        desc(testimonials.createdAt),
        asc(testimonials.id),
      );
    return rows.map(testimonialFromRow);
  }

  async save(item: Testimonial): Promise<void> {
    const row = testimonialToRow(item);
    await this.db
      .insert(testimonials)
      .values(row)
      .onConflictDoUpdate({
        target: testimonials.id,
        set: {
          clientName: row.clientName,
          content: row.content,
          rating: row.rating,
          imageUrl: row.imageUrl,
          featured: row.featured,
          published: row.published,
          sortOrder: row.sortOrder,
          createdAt: row.createdAt,
        },
      });
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(testimonials).where(eq(testimonials.id, id));
  }
}
