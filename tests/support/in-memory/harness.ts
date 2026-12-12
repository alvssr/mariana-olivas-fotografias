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
import { FIXED_NOW } from "./fixtures";

export interface Harness {
  repositories: InMemoryRepositories;
  unitOfWork: InMemoryUnitOfWork;
  idempotency: InMemoryIdempotencyStore;
  payments: FakePaymentGateway;
  storage: FakeStorage;
  watermark: FakeWatermark;
  hasher: FakeHasher;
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
    unitOfWork: new InMemoryUnitOfWork(repositories),
    idempotency: new InMemoryIdempotencyStore(),
    payments: new FakePaymentGateway(),
    storage: new FakeStorage(),
    watermark: new FakeWatermark(),
    hasher: new FakeHasher(),
    rateLimiter: new FakeRateLimiter(() => clock.date),
    logger: new FakeLogger(),
    clock,
    now: () => clock.date,
    idFactory: (prefix = "id") => `${prefix}-${(sequence += 1)}`,
  };
}
