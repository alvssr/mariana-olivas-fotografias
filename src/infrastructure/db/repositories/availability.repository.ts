import { and, eq, gte, lt, or } from "drizzle-orm";
import type { AvailabilitySource } from "@/application/use-cases/availability/list-monthly-availability.use-case";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import type { Database } from "../database";
import { proposals, quoteRequests } from "../schema";

export class DrizzleAvailabilityRepository implements AvailabilitySource {
  constructor(private readonly db: Database) {}

  async listEventDates(start: Date, end: Date) {
    return this.db
      .select({
        eventDate: quoteRequests.eventDate,
        quoteStatus: quoteRequests.status,
        proposalStatus: proposals.status,
        proposalExpiresAt: proposals.expiresAt,
      })
      .from(quoteRequests)
      .leftJoin(proposals, and(
        eq(proposals.quoteRequestId, quoteRequests.id),
        or(
          eq(proposals.id, quoteRequests.linkedProposalId),
          eq(proposals.status, ProposalStatus.ACCEPTED),
        ),
      ))
      .where(and(gte(quoteRequests.eventDate, start), lt(quoteRequests.eventDate, end)));
  }
}
