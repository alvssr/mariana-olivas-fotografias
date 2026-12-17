import type { Gallery } from "@/domain/entities/gallery";
import type { GalleryPhoto } from "@/domain/entities/gallery-photo";
import type { Order } from "@/domain/entities/order";
import type { PortfolioItem } from "@/domain/entities/portfolio-item";
import type { Proposal } from "@/domain/entities/proposal";
import type { QuoteRequest } from "@/domain/entities/quote-request";
import type { Transaction } from "@/domain/entities/transaction";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Email } from "@/domain/value-objects/email";
import type {
  GalleryRepository,
  PhotoCursorPage,
  PhotoCursorPageOptions,
} from "@/application/ports/gallery.repository";
import type {
  OrderListFilter,
  OrderRepository,
} from "@/application/ports/order.repository";
import type {
  PortfolioListOptions,
  PortfolioPage,
  PortfolioRepository,
} from "@/application/ports/portfolio.repository";
import type { ProposalRepository } from "@/application/ports/proposal.repository";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";
import type {
  TransactionListFilter,
  TransactionRepository,
} from "@/application/ports/transaction.repository";
import type { UnitOfWorkContext, UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type {
  WebhookEvent,
  WebhookEventRepository,
} from "@/application/ports/webhook-event.repository";
import type { IdempotencyStorePort } from "@/application/ports/idempotency-store.port";

interface Snapshotable {
  snapshot(): Map<string, unknown>;
  restore(state: Map<string, unknown>): void;
}

function inRange(date: Date, filter?: { from?: Date; to?: Date }): boolean {
  if (!filter) return true;
  if (filter.from && date.getTime() < filter.from.getTime()) return false;
  if (filter.to && date.getTime() > filter.to.getTime()) return false;
  return true;
}

export class InMemoryQuoteRequestRepository
  implements QuoteRequestRepository, Snapshotable
{
  private items = new Map<string, QuoteRequest>();

  async findById(id: string): Promise<QuoteRequest | null> {
    return this.items.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<QuoteRequest[]> {
    const target = Email.create(email).value;
    return [...this.items.values()].filter(
      (quote) => quote.email.value === target,
    );
  }

  async listAll(): Promise<QuoteRequest[]> {
    return [...this.items.values()].sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    );
  }

  async save(quoteRequest: QuoteRequest): Promise<void> {
    this.items.set(quoteRequest.id, quoteRequest);
  }

  seed(...quotes: QuoteRequest[]): void {
    for (const quote of quotes) {
      this.items.set(quote.id, quote);
    }
  }

  all(): QuoteRequest[] {
    return [...this.items.values()];
  }

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state as Map<string, QuoteRequest>);
  }
}

export class InMemoryProposalRepository
  implements ProposalRepository, Snapshotable
{
  private items = new Map<string, Proposal>();

  async findById(id: string): Promise<Proposal | null> {
    return this.items.get(id) ?? null;
  }

  async findByQuoteRequestId(quoteRequestId: string): Promise<Proposal[]> {
    return [...this.items.values()].filter(
      (proposal) => proposal.quoteRequestId === quoteRequestId,
    );
  }

  async save(proposal: Proposal): Promise<void> {
    this.items.set(proposal.id, proposal);
  }

  seed(...proposals: Proposal[]): void {
    for (const proposal of proposals) {
      this.items.set(proposal.id, proposal);
    }
  }

  all(): Proposal[] {
    return [...this.items.values()];
  }

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state as Map<string, Proposal>);
  }
}

export class InMemoryGalleryRepository
  implements GalleryRepository, Snapshotable
{
  private galleries = new Map<string, Gallery>();
  private photos = new Map<string, GalleryPhoto>();

  async findById(id: string): Promise<Gallery | null> {
    return this.galleries.get(id) ?? null;
  }

  async listPublic(): Promise<Gallery[]> {
    return [...this.galleries.values()]
      .filter(
        (gallery) =>
          gallery.type === GalleryType.PUBLIC_EVENT &&
          (gallery.status === GalleryStatus.READY ||
            gallery.status === GalleryStatus.DELIVERED),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async listAll(): Promise<Gallery[]> {
    return [...this.galleries.values()].sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    );
  }

  async countPhotos(galleryId: string): Promise<number> {
    return [...this.photos.values()].filter(
      (photo) => photo.galleryId === galleryId,
    ).length;
  }

  async findPhotoById(photoId: string): Promise<GalleryPhoto | null> {
    return this.photos.get(photoId) ?? null;
  }

  async findPhotosByGalleryId(
    galleryId: string,
    photoIds?: readonly string[],
  ): Promise<GalleryPhoto[]> {
    const allowed = photoIds ? new Set(photoIds) : null;
    return [...this.photos.values()].filter(
      (photo) =>
        photo.galleryId === galleryId && (!allowed || allowed.has(photo.id)),
    );
  }

  async listPhotos(
    galleryId: string,
    options: PhotoCursorPageOptions,
  ): Promise<PhotoCursorPage> {
    const sorted = [...this.photos.values()]
      .filter((photo) => photo.galleryId === galleryId)
      .sort(
        (a, b) =>
          a.displayOrder - b.displayOrder || a.id.localeCompare(b.id),
      );

    let start = 0;
    if (options.cursor) {
      const index = sorted.findIndex((photo) => photo.id === options.cursor);
      start = index >= 0 ? index + 1 : 0;
    }
    const items = sorted.slice(start, start + options.limit);
    const hasMore = start + options.limit < sorted.length;
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]!.id : null,
    };
  }

  async save(gallery: Gallery): Promise<void> {
    this.galleries.set(gallery.id, gallery);
  }

  async savePhotos(photos: readonly GalleryPhoto[]): Promise<void> {
    for (const photo of photos) {
      this.photos.set(photo.id, photo);
    }
  }

  seedGallery(...galleries: Gallery[]): void {
    for (const gallery of galleries) {
      this.galleries.set(gallery.id, gallery);
    }
  }

  seedPhotos(...photos: GalleryPhoto[]): void {
    for (const photo of photos) {
      this.photos.set(photo.id, photo);
    }
  }

  allGalleries(): Gallery[] {
    return [...this.galleries.values()];
  }

  allPhotos(): GalleryPhoto[] {
    return [...this.photos.values()];
  }

  snapshot(): Map<string, unknown> {
    const state = new Map<string, unknown>();
    for (const [id, gallery] of this.galleries) state.set(`g:${id}`, gallery);
    for (const [id, photo] of this.photos) state.set(`p:${id}`, photo);
    return state;
  }

  restore(state: Map<string, unknown>): void {
    this.galleries = new Map();
    this.photos = new Map();
    for (const [key, value] of state) {
      if (key.startsWith("g:")) {
        this.galleries.set(key.slice(2), value as Gallery);
      } else {
        this.photos.set(key.slice(2), value as GalleryPhoto);
      }
    }
  }
}

export class InMemoryOrderRepository
  implements OrderRepository, Snapshotable
{
  private items = new Map<string, Order>();

  async findById(id: string): Promise<Order | null> {
    return this.items.get(id) ?? null;
  }

  async findByClientEmail(email: string): Promise<Order[]> {
    const target = Email.create(email).value;
    return [...this.items.values()].filter(
      (order) => order.clientEmail?.value === target,
    );
  }

  async list(filter?: OrderListFilter): Promise<Order[]> {
    return [...this.items.values()].filter((order) =>
      inRange(order.createdAt, filter),
    );
  }

  async save(order: Order): Promise<void> {
    this.items.set(order.id, order);
  }

  seed(...orders: Order[]): void {
    for (const order of orders) {
      this.items.set(order.id, order);
    }
  }

  all(): Order[] {
    return [...this.items.values()];
  }

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state as Map<string, Order>);
  }
}

export class InMemoryTransactionRepository
  implements TransactionRepository, Snapshotable
{
  private items = new Map<string, Transaction>();

  async findById(id: string): Promise<Transaction | null> {
    return this.items.get(id) ?? null;
  }

  async findByExternalId(externalId: string): Promise<Transaction | null> {
    return (
      [...this.items.values()].find(
        (transaction) => transaction.externalId === externalId,
      ) ?? null
    );
  }

  async findByOrderId(orderId: string): Promise<Transaction[]> {
    return [...this.items.values()].filter(
      (transaction) => transaction.orderId === orderId,
    );
  }

  async list(filter?: TransactionListFilter): Promise<Transaction[]> {
    return [...this.items.values()].filter((transaction) =>
      inRange(transaction.createdAt, filter),
    );
  }

  async save(transaction: Transaction): Promise<void> {
    this.items.set(transaction.id, transaction);
  }

  seed(...transactions: Transaction[]): void {
    for (const transaction of transactions) {
      this.items.set(transaction.id, transaction);
    }
  }

  all(): Transaction[] {
    return [...this.items.values()];
  }

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state as Map<string, Transaction>);
  }
}

export class InMemoryWebhookEventRepository
  implements WebhookEventRepository, Snapshotable
{
  private items = new Map<string, WebhookEvent>();

  async findByGatewayEventId(
    gatewayEventId: string,
  ): Promise<WebhookEvent | null> {
    return this.items.get(gatewayEventId) ?? null;
  }

  async save(event: WebhookEvent): Promise<void> {
    this.items.set(event.gatewayEventId, event);
  }

  all(): WebhookEvent[] {
    return [...this.items.values()];
  }

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state as Map<string, WebhookEvent>);
  }
}

export class InMemoryPortfolioRepository implements PortfolioRepository {
  private items = new Map<string, PortfolioItem>();

  async findById(id: string): Promise<PortfolioItem | null> {
    return this.items.get(id) ?? null;
  }

  async listPublished(options: PortfolioListOptions): Promise<PortfolioPage> {
    const filtered = [...this.items.values()].filter(
      (item) =>
        item.published &&
        (!options.category || item.category === options.category),
    );
    const start = options.cursor
      ? Math.max(
          0,
          filtered.findIndex((item) => item.id === options.cursor) + 1,
        )
      : 0;
    const items = filtered.slice(start, start + options.limit);
    const hasMore = start + options.limit < filtered.length;
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]!.id : null,
    };
  }

  async save(item: PortfolioItem): Promise<void> {
    this.items.set(item.id, item);
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }

  seed(...items: PortfolioItem[]): void {
    for (const item of items) {
      this.items.set(item.id, item);
    }
  }
}

export interface InMemoryRepositories {
  quoteRequests: InMemoryQuoteRequestRepository;
  proposals: InMemoryProposalRepository;
  galleries: InMemoryGalleryRepository;
  orders: InMemoryOrderRepository;
  transactions: InMemoryTransactionRepository;
  webhookEvents: InMemoryWebhookEventRepository;
}

export function createInMemoryRepositories(): InMemoryRepositories {
  return {
    quoteRequests: new InMemoryQuoteRequestRepository(),
    proposals: new InMemoryProposalRepository(),
    galleries: new InMemoryGalleryRepository(),
    orders: new InMemoryOrderRepository(),
    transactions: new InMemoryTransactionRepository(),
    webhookEvents: new InMemoryWebhookEventRepository(),
  };
}

export class InMemoryUnitOfWork implements UnitOfWorkPort {
  constructor(private readonly repositories: InMemoryRepositories) {}

  async run<T>(work: (context: UnitOfWorkContext) => Promise<T>): Promise<T> {
    const entries = Object.values(this.repositories) as unknown as Snapshotable[];
    const snapshots = entries.map((repository) => repository.snapshot());
    try {
      return await work(this.repositories);
    } catch (error) {
      entries.forEach((repository, index) => {
        repository.restore(snapshots[index]!);
      });
      throw error;
    }
  }
}

export class InMemoryIdempotencyStore implements IdempotencyStorePort {
  private items = new Map<string, unknown>();

  async get<T>(scope: string, key: string): Promise<T | null> {
    const value = this.items.get(`${scope}::${key}`);
    return (value as T | undefined) ?? null;
  }

  async set<T>(scope: string, key: string, value: T): Promise<void> {
    this.items.set(`${scope}::${key}`, value);
  }

  clear(): void {
    this.items.clear();
  }
}
