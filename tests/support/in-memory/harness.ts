import {
  createInMemoryRepositories,
  InMemoryIdempotencyStore,
  InMemoryUnitOfWork,
  type InMemoryRepositories,
} from "./repositories";
import {
  FakeHasher,
  FakeLogger,
  FakePaymentGateway,
  FakeRateLimiter,
  FakeStorage,
  FakeWatermark,
} from "./fakes";
import type { AvailabilitySource } from "@/application/use-cases/availability/list-monthly-availability.use-case";
import type { AdminCredentialsRepository } from "@/application/ports/admin-credentials.repository";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { FIXED_NOW } from "./fixtures";

export interface Harness {
  availability: AvailabilitySource;
  repositories: InMemoryRepositories;
  unitOfWork: InMemoryUnitOfWork;
  idempotency: InMemoryIdempotencyStore;
  payments: FakePaymentGateway;
  storage: FakeStorage;
  watermark: FakeWatermark;
  hasher: FakeHasher;
  adminPasswordHasher: FakeHasher;
  adminCredentials: AdminCredentialsRepository;
  rateLimiter: FakeRateLimiter;
  logger: FakeLogger;
  clock: { date: Date };
  now: () => Date;
  idFactory: (prefix?: string) => string;
}

export function createHarness(): Harness {
  const repositories = createInMemoryRepositories();
  const clock = { date: FIXED_NOW };
  let sequence = 0;

  return {
    repositories,
    availability: {
      async listEventDates(start, end) {
        return repositories.quoteRequests.all()
          .filter((quote) => quote.eventDate >= start && quote.eventDate < end)
          .flatMap((quote) => {
            const matches = repositories.proposals.all().filter((proposal) =>
              proposal.quoteRequestId === quote.id &&
              (proposal.id === quote.linkedProposalId || proposal.status === ProposalStatus.ACCEPTED));
            return (matches.length ? matches : [null]).map((proposal) => ({
              eventDate: quote.eventDate,
              quoteStatus: quote.status,
              proposalStatus: proposal?.status ?? null,
              proposalExpiresAt: proposal?.expiresAt ?? null,
            }));
          });
      },
    },
    unitOfWork: new InMemoryUnitOfWork(repositories),
    idempotency: repositories.idempotency,
    payments: new FakePaymentGateway(),
    storage: new FakeStorage(),
    watermark: new FakeWatermark(),
    hasher: new FakeHasher(),
    adminPasswordHasher: new FakeHasher(),
    adminCredentials: {
      async get() { return { passwordHash: null, version: 0 }; },
      async rotatePassword() { return false; },
    },
    rateLimiter: new FakeRateLimiter(() => clock.date),
    logger: new FakeLogger(),
    clock,
    now: () => clock.date,
    idFactory: (prefix = "id") => `${prefix}-${(sequence += 1)}`,
  };
}
