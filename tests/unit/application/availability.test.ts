import { expect, it, vi } from "vitest";
import { ListMonthlyAvailabilityUseCase } from "@/application/use-cases/availability/list-monthly-availability.use-case";

it("resolve a disponibilidade mensal, ignora propostas expiradas e prioriza reservas", async () => {
  const now = new Date("2028-02-03T02:00:00Z");
  const pending = {
    eventDate: new Date("2028-02-12T00:00:00Z"),
    quoteStatus: "PROPOSAL_SENT",
    proposalStatus: "SENT",
    proposalExpiresAt: new Date("2028-02-05T00:00:00Z"),
  };
  const listEventDates = vi.fn(async () => [
    { ...pending, quoteStatus: "WON" },
    pending,
    { ...pending, eventDate: new Date("2028-02-19T00:00:00Z"), proposalStatus: "COUNTER_PROPOSAL" },
    { ...pending, eventDate: new Date("2028-02-20T00:00:00Z"), proposalExpiresAt: now },
    { ...pending, eventDate: new Date("2028-02-21T00:00:00Z"), quoteStatus: "LOST" },
  ]);
  const result = await new ListMonthlyAvailabilityUseCase({ listEventDates }).execute("2028-02", now);
  expect(listEventDates).toHaveBeenCalledWith(new Date("2028-02-01"), new Date("2028-03-01"));
  expect(result.days).toHaveLength(29);
  expect(result.days[0].status).toBe("past");
  expect(result.days[1].status).toBe("available");
  expect(result.days.slice(18, 21).map(({ status }) => status)).toEqual(["pending", "available", "available"]);
  expect(result.days[11].status).toBe("occupied");
});
