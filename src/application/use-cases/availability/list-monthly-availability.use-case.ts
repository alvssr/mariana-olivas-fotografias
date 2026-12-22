import { z } from "zod";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { isWonQuoteStatus, QuoteRequestStatus } from "@/domain/enums/quote-request-status";

const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const pending: ReadonlySet<string> = new Set([
  ProposalStatus.SENT, ProposalStatus.VIEWED, ProposalStatus.COUNTER_PROPOSAL,
]);

export type AvailabilityStatus = "available" | "pending" | "occupied" | "past";
export type MonthlyAvailability = {
  month: string;
  days: { date: string; status: AvailabilityStatus }[];
};

export interface AvailabilitySource {
  listEventDates(start: Date, end: Date): Promise<{
    eventDate: Date;
    quoteStatus: string;
    proposalStatus: string | null;
    proposalExpiresAt: Date | null;
  }[]>;
}

export class ListMonthlyAvailabilityUseCase {
  constructor(private readonly source: AvailabilitySource) {}

  async execute(rawMonth: unknown, now = new Date()): Promise<MonthlyAvailability> {
    const month = monthSchema.parse(rawMonth);
    const start = new Date(month + "-01T00:00:00Z");
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(now);
    const reservations = new Map<string, "pending" | "occupied">();

    for (const event of await this.source.listEventDates(start, end)) {
      const date = event.eventDate.toISOString().slice(0, 10);
      if (isWonQuoteStatus(event.quoteStatus) ||
          event.proposalStatus === ProposalStatus.ACCEPTED) {
        reservations.set(date, "occupied");
      } else if (reservations.get(date) !== "occupied" &&
          event.quoteStatus !== QuoteRequestStatus.LOST &&
          event.proposalStatus && pending.has(event.proposalStatus) &&
          event.proposalExpiresAt && event.proposalExpiresAt > now) {
        reservations.set(date, "pending");
      }
    }

    const days: MonthlyAvailability["days"] = [];
    for (const day = new Date(start); day < end; day.setUTCDate(day.getUTCDate() + 1)) {
      const date = day.toISOString().slice(0, 10);
      days.push({ date, status: date < today ? "past" : reservations.get(date) ?? "available" });
    }
    return { month, days };
  }
}
