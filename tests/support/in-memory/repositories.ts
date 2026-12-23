import type { Gallery } from "@/domain/entities/gallery";
import { GalleryPhoto } from "@/domain/entities/gallery-photo";
import type { Order } from "@/domain/entities/order";
import type { PortfolioCollection } from "@/domain/entities/portfolio-collection";
import type { PortfolioItem } from "@/domain/entities/portfolio-item";
import type { Proposal } from "@/domain/entities/proposal";
import type { QuoteRequest } from "@/domain/entities/quote-request";
import { SiteContent, type SiteContentDetailsUpdate } from "@/domain/entities/site-content";
import type { Testimonial } from "@/domain/entities/testimonial";
import type { Transaction } from "@/domain/entities/transaction";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Email } from "@/domain/value-objects/email";
import { albumDeliveryDeadline, planAlbumMediaRemoval } from "@/domain/services/album-delivery";
import type {
  GalleryArchiveOptions,
  GalleryArchiveResult,
  GalleryDeletionResult,
  GalleryRepository,
  PhotoCursorPage,
  PhotoCursorPageOptions,
} from "@/application/ports/gallery.repository";
import type {
  MonthlyRevenueTotals,
  OrderDashboardTotals,
  OrderListFilter,
  OrderRepository,
} from "@/application/ports/order.repository";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type {
  PortfolioListOptions,
  PortfolioPage,
  PortfolioRepository,
} from "@/application/ports/portfolio.repository";
import type { ProposalRepository } from "@/application/ports/proposal.repository";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";
import type { SiteContentRepository } from "@/application/ports/site-content.repository";
import type { TestimonialRepository } from "@/application/ports/testimonial.repository";
import type {
  MonthlyRefundTotals,
  StatementRow,
  TransactionListFilter,
  TransactionRepository,
  TransactionStatementFilter,
} from "@/application/ports/transaction.repository";
import type { UnitOfWorkContext, UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type {
  WebhookEvent,
  WebhookEventRepository,
} from "@/application/ports/webhook-event.repository";
import type { AdminSession, AdminSessionRepository } from "@/application/ports/admin-session.repository";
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

function inExclusiveRange(
  date: Date,
  range: { from: Date; to: Date },
): boolean {
  const time = date.getTime();
  return time >= range.from.getTime() && time < range.to.getTime();
}

function utcMonthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export class InMemoryQuoteRequestRepository
  implements QuoteRequestRepository, Snapshotable
{
  private items = new Map<string, QuoteRequest>();

  async findById(id: string): Promise<QuoteRequest | null> {
    return this.items.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<QuoteRequest[]> {
    const target = Email.reconstitute(email).value;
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

  async saveGalleryLink(quoteRequest: QuoteRequest): Promise<void> {
    await this.save(quoteRequest);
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
  private contractClauses = new Map<string, string>();

  async findContractClauses(proposalId: string): Promise<string | null> {
    return this.contractClauses.get(proposalId) ?? null;
  }

  async saveContractClauses(proposalId: string, clauses: string): Promise<void> {
    this.contractClauses.set(proposalId, clauses);
  }

  async deleteContractsByQuoteRequestId(quoteRequestId: string): Promise<void> {
    for (const proposal of await this.findByQuoteRequestId(quoteRequestId)) {
      this.contractClauses.delete(proposal.id);
    }
  }

  async findById(id: string): Promise<Proposal | null> {
    return this.items.get(id) ?? null;
  }

  findByIdForUpdate(id: string): Promise<Proposal | null> {
    return this.findById(id);
  }

  async findByPublicCode(publicCode: string): Promise<Proposal | null> {
    const code = publicCode.trim().toUpperCase();
    return (
      [...this.items.values()].find(
        (proposal) => proposal.publicCode === code,
      ) ?? null
    );
  }

  async listAll(): Promise<Proposal[]> {
    return [...this.items.values()].sort(
      (a, b) =>
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    );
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
    return new Map<string, unknown>([
      ["items", new Map(this.items)],
      ["contractClauses", new Map(this.contractClauses)],
    ]);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state.get("items") as Map<string, Proposal>);
    this.contractClauses = new Map(state.get("contractClauses") as Map<string, string>);
  }
}

export class InMemoryGalleryRepository
  implements GalleryRepository, Snapshotable
{
  private galleries = new Map<string, Gallery>();
  private photos = new Map<string, GalleryPhoto>();
  private pendingMedia = new Map<string, string[]>();

  constructor(private readonly listOrders: () => readonly Order[] = () => []) {}

  async findById(id: string): Promise<Gallery | null> {
    return this.galleries.get(id) ?? null;
  }

  async hasPublishedPrivateAlbums(now: Date): Promise<boolean> {
    return (await this.listAll()).some((gallery) =>
      gallery.isPrivate && !gallery.isExpired(now) &&
      (gallery.status === GalleryStatus.READY || gallery.status === GalleryStatus.DELIVERED));
  }

  async findFirstPhotosByGalleryIds(galleryIds: readonly string[]): Promise<GalleryPhoto[]> {
    const ids = new Set(galleryIds);
    const photos = this.allPhotos().filter((photo) => ids.has(photo.galleryId))
      .sort((a, b) => a.displayOrder - b.displayOrder || a.id.localeCompare(b.id));
    const firstPhotos = new Map<string, GalleryPhoto>();
    for (const photo of photos) {
      if (!firstPhotos.has(photo.galleryId)) firstPhotos.set(photo.galleryId, photo);
    }
    return [...firstPhotos.values()];
  }

  async listPublic(now: Date): Promise<Gallery[]> {
    return [...this.galleries.values()]
      .filter(
        (gallery) =>
          gallery.type === GalleryType.PUBLIC_EVENT && !gallery.isExpired(now) &&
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
      (photo) => photo.galleryId === galleryId && photo.mediaType === "PHOTO" && photo.previewKey !== null,
    ).length;
  }

  async findPhotoById(photoId: string): Promise<GalleryPhoto | null> {
    return this.photos.get(photoId) ?? null;
  }

  async findPhotosByIds(photoIds: readonly string[]): Promise<GalleryPhoto[]> {
    return photoIds.flatMap((id) => {
      const photo = this.photos.get(id);
      return photo ? [photo] : [];
    });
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
    const delivery = options.delivery;

    let start = 0;
    if (options.cursor) {
      const index = sorted.findIndex((photo) => photo.id === options.cursor);
      start = index >= 0 ? index + 1 : 0;
    }
    const orders = delivery ? new Map(this.listOrders().map((order) => [order.id, order])) : null;
    const remaining = sorted.slice(start).filter((photo) => {
      if (!delivery) return true;
      const order = photo.orderId && orders?.get(photo.orderId);
      return order && photo.paid && order.isPaid && !order.isDisputed &&
        (order.isAlbumCart ? order.photoIds.includes(photo.id) : order.galleryId === galleryId) &&
        delivery.now.getTime() < albumDeliveryDeadline(order, delivery.closedAt);
    });
    const items = remaining.slice(0, options.limit);
    const hasMore = options.limit < remaining.length;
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

  async savePhotoPreviews(
    galleryId: string,
    previews: readonly { id: string; originalKey: string; previewKey: string }[],
    now: Date,
  ): Promise<number> {
    const gallery = this.galleries.get(galleryId);
    const orphaned = new Set(this.pendingMedia.get(galleryId));
    let saved = 0;
    for (const { id, originalKey, previewKey } of previews) {
      const photo = this.photos.get(id);
      if (gallery && !gallery.isExpired(now) && photo?.galleryId === galleryId &&
          photo.originalKey === originalKey && photo.mediaType === "PHOTO" && !photo.previewKey) {
        this.updatePhoto(photo, { previewKey });
        saved += 1;
      } else {
        orphaned.add(previewKey);
      }
    }
    if (orphaned.size) this.pendingMedia.set(galleryId, [...orphaned]);
    return saved;
  }

  async markPhotosSelected(galleryId: string, photoIds: readonly string[]): Promise<void> {
    const photos = await this.findPhotosByGalleryId(galleryId, photoIds);
    for (const photo of photos) this.updatePhoto(photo, { selected: true });
  }

  private updatePhoto(photo: GalleryPhoto, changes: Partial<Parameters<typeof GalleryPhoto.create>[0]>) {
    this.photos.set(photo.id, GalleryPhoto.create({
        id: photo.id,
        galleryId: photo.galleryId,
        mediaType: photo.mediaType,
        fileName: photo.fileName,
        originalKey: photo.originalKey,
        previewKey: photo.previewKey ?? undefined,
        width: photo.width,
        height: photo.height,
        selected: photo.selected,
        paid: photo.paid,
        includedInPackage: photo.includedInPackage,
        orderId: photo.orderId ?? undefined,
        displayOrder: photo.displayOrder,
        ...changes,
    }));
  }

  async countVideos(galleryId: string): Promise<number> {
    const media = await this.findPhotosByGalleryId(galleryId);
    return media.filter(item => item.mediaType === "VIDEO").length;
  }

  async countIncludedVideos(galleryId: string): Promise<number> {
    const media = await this.findPhotosByGalleryId(galleryId);
    return media.filter(item => item.mediaType === "VIDEO" && item.includedInPackage).length;
  }

  async deletePhotos(galleryId: string, photoIds: readonly string[]): Promise<GalleryDeletionResult> {
    return this.deleteMedia(galleryId, photoIds);
  }

  async archiveGallery(galleryId: string, options: GalleryArchiveOptions): Promise<GalleryArchiveResult> {
    const gallery = this.galleries.get(galleryId);
    if (!gallery) return { status: "gallery-not-found" };
    const { now, dryRun, expiredOnly, confirmedOrderCount } = options;
    if (expiredOnly && (!gallery.expiresAt || gallery.expiresAt > now)) return { status: "not-expired" };
    const media = this.allPhotos().filter((photo) => photo.galleryId === galleryId);
    const mediaIds = new Set(media.map((photo) => photo.id));
    const orderIds = new Set(media.map((photo) => photo.orderId));
    const linked = this.listOrders().filter((order) => order.galleryId === galleryId || orderIds.has(order.id) ||
      (order.isAlbumCart && order.photoIds.some((id) => mediaIds.has(id))));
    const closedAt = gallery.expiresAt && gallery.expiresAt < now ? gallery.expiresAt : now;
    const removable = planAlbumMediaRemoval(media, linked, closedAt, now);
    const retainedPhotoCount = media.length - removable.length;
    const newlyArchived = gallery.status !== GalleryStatus.ARCHIVED;
    if (!dryRun && !expiredOnly && newlyArchived && (linked.length || retainedPhotoCount) &&
        linked.length !== confirmedOrderCount) return { status: "confirmation-required" };
    if (!dryRun) {
      if (newlyArchived) {
        gallery.updateDetails({ expiresAt: closedAt, coverPhotoId: null });
        gallery.archive();
      }
      const ids = new Set(removable.map(({ id }) => id));
      const retainedKeys = new Set(media.filter(({ id }) => !ids.has(id))
        .flatMap(({ originalKey, previewKey }) => [originalKey, previewKey]));
      const keys = new Set(this.pendingMedia.get(galleryId));
      for (const photo of removable) {
        if (!retainedKeys.has(photo.originalKey)) keys.add(photo.originalKey);
        if (photo.previewKey && !retainedKeys.has(photo.previewKey)) keys.add(photo.previewKey);
        this.photos.delete(photo.id);
      }
      if (keys.size) this.pendingMedia.set(galleryId, [...keys]);
    }
    return { status: "archived", title: gallery.title, newlyArchived, retainedPhotoCount,
      linkedOrderCount: linked.length, removedPhotoCount: removable.length };
  }

  async listGalleryCleanupIds(now: Date): Promise<string[]> {
    const expiredIds = [...this.galleries.values()].filter((gallery) => gallery.expiresAt && gallery.expiresAt <= now &&
      (gallery.status !== GalleryStatus.ARCHIVED || this.allPhotos().some((photo) => photo.galleryId === gallery.id)))
      .map(({ id }) => id);
    return [...new Set([...expiredIds, ...this.pendingMedia.keys()])];
  }

  private deleteMedia(galleryId: string, photoIds: readonly string[]): GalleryDeletionResult {
    const gallery = this.galleries.get(galleryId);
    if (!gallery) return { status: "gallery-not-found" };

    const selection = new Set(photoIds);
    const photos = this.allPhotos().filter((photo) =>
      photo.galleryId === galleryId && selection.has(photo.id),
    );
    if (photos.length !== photoIds.length) return { status: "media-not-found" };
    if (photos.some((photo) =>
      photo.paid || photo.orderId !== null || photo.includedInPackage,
    )) {
      return { status: "conflict" };
    }

    const ids = new Set(photos.map((photo) => photo.id));
    if (this.listOrders().some((order) =>
      (order.galleryId === galleryId || order.isAlbumCart) && order.type === OrderType.ALBUM &&
      order.status !== OrderStatus.CANCELLED && order.status !== OrderStatus.REFUNDED &&
      order.photoIds.some((id) => ids.has(id)),
    )) return { status: "conflict" };

    const keys = new Set(this.pendingMedia.get(galleryId));
    for (const photo of photos) {
      keys.add(photo.originalKey);
      if (photo.previewKey) keys.add(photo.previewKey);
      this.photos.delete(photo.id);
    }
    if (keys.size) this.pendingMedia.set(galleryId, [...keys]);
    if (gallery.coverPhotoId && ids.has(gallery.coverPhotoId)) {
      gallery.updateDetails({ coverPhotoId: null });
    }
    return { status: "deleted", title: gallery.title, removedPhotoCount: photos.length };
  }

  async listPendingMediaCleanup(galleryId: string): Promise<string[]> {
    return [...(this.pendingMedia.get(galleryId) ?? [])];
  }

  async acknowledgeMediaCleanup(galleryId: string, keys: readonly string[]): Promise<void> {
    const completed = new Set(keys);
    const pending = this.pendingMedia.get(galleryId)?.filter((key) => !completed.has(key));
    if (pending?.length) this.pendingMedia.set(galleryId, pending);
    else this.pendingMedia.delete(galleryId);
  }

  async countIncludedPhotos(galleryId: string): Promise<number> {
    const photos = await this.findPhotosByGalleryId(galleryId);
    const included = photos.filter((photo) => photo.mediaType === "PHOTO" && photo.includedInPackage).length;
    const legacy = this.listOrders()
      .filter((order) => order.galleryId === galleryId && order.type === "EXTRA_PHOTOS" &&
        order.status !== "REFUNDED" && order.status !== "CANCELLED")
      .reduce((used, order) => used + Math.max(0,
        photos.filter((photo) => photo.orderId === order.id).length -
        order.items.reduce((sum, item) => sum + item.quantity, 0)), 0);
    return included + legacy;
  }

  async grantIncludedPhotos(galleryId: string, photoIds: readonly string[]): Promise<boolean> {
    const photos = await this.findPhotosByGalleryId(galleryId, photoIds);
    if (photos.length !== photoIds.length || photos.some((photo) => photo.orderId || photo.paid)) return false;
    for (const photo of photos) this.updatePhoto(photo, { includedInPackage: true, selected: true });
    return true;
  }

  private assignOrderPhotos(galleryId: string | null, photoIds: readonly string[], orderId: string, paid: boolean) {
    const photos = photoIds.flatMap((id) => {
      const photo = this.photos.get(id);
      return photo ? [photo] : [];
    });
    if ((!paid && photos.length !== photoIds.length) || photos.some((photo) =>
      photo.galleryId !== galleryId || photo.includedInPackage || (!paid && photo.paid) ||
      (photo.orderId && photo.orderId !== orderId))) return false;
    for (const photo of photos) this.updatePhoto(photo, paid ? { orderId, paid, selected: true } : { orderId });
    return true;
  }

  async reservePhotos(galleryId: string, photoIds: readonly string[], orderId: string): Promise<boolean> {
    return this.assignOrderPhotos(galleryId, photoIds, orderId, false);
  }

  async confirmPhotoPurchase(galleryId: string | null, photoIds: readonly string[], orderId: string): Promise<boolean> {
    if (galleryId === null) {
      for (const id of photoIds) {
        const photo = this.photos.get(id);
        if (photo?.orderId === orderId) this.updatePhoto(photo, { paid: true, selected: true });
      }
      return true;
    }
    return this.assignOrderPhotos(galleryId, photoIds, orderId, true);
  }

  async releaseOrderPhotos(orderId: string): Promise<void> {
    for (const photo of this.photos.values()) {
      if (photo.orderId === orderId) this.updatePhoto(photo, { orderId: undefined, paid: false, selected: false });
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
    for (const [id, keys] of this.pendingMedia) state.set(`c:${id}`, keys);
    return state;
  }

  restore(state: Map<string, unknown>): void {
    this.galleries = new Map();
    this.photos = new Map();
    this.pendingMedia = new Map();
    for (const [key, value] of state) {
      if (key.startsWith("g:")) {
        this.galleries.set(key.slice(2), value as Gallery);
      } else if (key.startsWith("p:")) {
        this.photos.set(key.slice(2), value as GalleryPhoto);
      } else if (key.startsWith("c:")) {
        this.pendingMedia.set(key.slice(2), value as string[]);
      }
    }
  }
}

export class InMemoryOrderRepository
  implements OrderRepository, Snapshotable
{
  private items = new Map<string, Order>();
  private downloadTokens = new Map<string, string>();

  async findById(id: string): Promise<Order | null> {
    return this.items.get(id) ?? null;
  }

  findByIdForUpdate(id: string): Promise<Order | null> {
    return this.findById(id);
  }

  async findByDownloadToken(token: string): Promise<Order | null> {
    const orderId = this.downloadTokens.get(token);
    return orderId ? this.findById(orderId) : null;
  }

  findByDownloadTokenForUpdate(token: string): Promise<Order | null> {
    return this.findByDownloadToken(token);
  }

  async setDownloadToken(orderId: string, token: string): Promise<void> {
    this.downloadTokens.set(token, orderId);
  }

  async findByClientEmail(email: string): Promise<Order[]> {
    const target = Email.reconstitute(email).value;
    return [...this.items.values()].filter(
      (order) => order.clientEmail?.value === target,
    );
  }

  async list(filter?: OrderListFilter): Promise<Order[]> {
    return [...this.items.values()].filter((order) =>
      inRange(order.createdAt, filter),
    );
  }

  async summarizeForDashboard(filter?: OrderListFilter): Promise<OrderDashboardTotals> {
    const totals: OrderDashboardTotals = { grossCents: 0, receivableCents: 0, paidOrders: 0, revenueByOrigin: [] };
    const byOrigin = new Map<OrderType, OrderDashboardTotals["revenueByOrigin"][number]>();
    const orders = [...this.items.values()]
      .filter((order) => inRange(order.createdAt, filter))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.type.localeCompare(b.type));

    for (const order of orders) {
      const cents = order.total.toCents();
      if (order.status === OrderStatus.PENDING || order.status === OrderStatus.AWAITING_PAYMENT) {
        totals.receivableCents += cents;
      }
      if (!order.paidAt) continue;
      totals.grossCents += cents;
      totals.paidOrders++;
      const origin = byOrigin.get(order.type) ?? { origin: order.type, orders: 0, grossCents: 0 };
      origin.orders++;
      origin.grossCents += cents;
      byOrigin.set(order.type, origin);
    }

    totals.revenueByOrigin = [...byOrigin.values()];
    return totals;
  }

  async summarizeMonthlyPaidRevenue(range: {
    from: Date;
    to: Date;
  }): Promise<MonthlyRevenueTotals[]> {
    const totals = new Map<string, number>();
    for (const order of this.items.values()) {
      if (!order.paidAt || !inExclusiveRange(order.paidAt, range)) continue;
      const month = utcMonthKey(order.paidAt);
      totals.set(month, (totals.get(month) ?? 0) + order.total.toCents());
    }
    return [...totals].map(([month, cents]) => ({ month, cents }));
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
    return new Map<string, unknown>([
      ["orders", new Map(this.items)],
      ["tokens", new Map(this.downloadTokens)],
    ]);
  }

  restore(state: Map<string, unknown>): void {
    this.items = state.get("orders") as Map<string, Order>;
    this.downloadTokens = state.get("tokens") as Map<string, string>;
  }
}

export class InMemoryTransactionRepository
  implements TransactionRepository, Snapshotable
{
  private items = new Map<string, Transaction>();

  constructor(private readonly listOrders: () => readonly Order[] = () => []) {}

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

  async listStatement(
    filter?: TransactionStatementFilter,
  ): Promise<StatementRow[]> {
    const orderById = new Map(
      this.listOrders().map((order) => [order.id, order]),
    );
    const rows = [...this.items.values()]
      .filter((transaction) => inRange(transaction.createdAt, filter))
      .filter(
        (transaction) => !filter?.status || transaction.status === filter.status,
      )
      .filter(
        (transaction) => !filter?.method || transaction.method === filter.method,
      )
      .map((transaction) => ({
        transaction,
        origin: orderById.get(transaction.orderId)?.type ?? null,
        orderStatus: orderById.get(transaction.orderId)?.status ?? null,
        disputedAt: orderById.get(transaction.orderId)?.disputedAt ?? null,
      }))
      .filter((row) => !filter?.origin || row.origin === filter.origin)
      .sort(
        (a, b) =>
          b.transaction.createdAt.getTime() -
            a.transaction.createdAt.getTime() ||
          a.transaction.id.localeCompare(b.transaction.id),
      );
    const start = filter?.offset ?? 0;
    return filter?.limit !== undefined
      ? rows.slice(start, start + filter.limit)
      : rows.slice(start);
  }

  async sumRefundedCents(filter?: TransactionListFilter): Promise<number> {
    return [...this.items.values()]
      .filter((transaction) => transaction.status === TransactionStatus.REFUNDED && inRange(transaction.createdAt, filter))
      .reduce((total, transaction) => total + transaction.amount.toCents(), 0);
  }

  async summarizeGatewayRevenue(filter?: TransactionListFilter) {
    const byId = new Map(this.listOrders().map((order) => [order.id, order]));
    const totals = { grossCents: 0, netCents: 0, reportedPayments: 0, missingPayments: 0 };
    for (const transaction of this.items.values()) {
      const order = byId.get(transaction.orderId);
      if (transaction.status !== TransactionStatus.PAID || !order?.isPaid || order.isDisputed ||
          !inRange(transaction.createdAt, filter)) continue;
      if (!transaction.gatewayNet) {
        totals.missingPayments += 1;
        continue;
      }
      totals.grossCents += transaction.amount.toCents();
      totals.netCents += transaction.gatewayNet.toCents();
      totals.reportedPayments += 1;
    }
    return totals;
  }

  async summarizeMonthlyRefundedCents(range: {
    from: Date;
    to: Date;
  }): Promise<MonthlyRefundTotals[]> {
    const totals = new Map<string, number>();
    for (const transaction of this.items.values()) {
      if (
        transaction.status !== TransactionStatus.REFUNDED ||
        !inExclusiveRange(transaction.createdAt, range)
      ) {
        continue;
      }
      const month = utcMonthKey(transaction.createdAt);
      totals.set(
        month,
        (totals.get(month) ?? 0) + transaction.amount.toCents(),
      );
    }
    return [...totals].map(([month, cents]) => ({ month, cents }));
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

  async claim(event: WebhookEvent): Promise<WebhookEvent | null> {
    const existing = this.items.get(event.gatewayEventId);
    if (!existing) {
      this.items.set(event.gatewayEventId, event);
      return event;
    }
    if (existing.processedAt) return null;
    const claimed: WebhookEvent = {
      ...existing,
      eventType: event.eventType,
      processedAt: event.processedAt,
    };
    this.items.set(event.gatewayEventId, claimed);
    return claimed;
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

export class InMemoryAdminSessionRepository
  implements AdminSessionRepository
{
  private items = new Map<string, AdminSession>();

  async create(session: AdminSession): Promise<void> {
    this.items.set(session.id, { ...session });
  }

  async findById(id: string): Promise<AdminSession | null> {
    const session = this.items.get(id);
    return session ? { ...session } : null;
  }

  async revoke(id: string, revokedAt: Date): Promise<void> {
    const session = this.items.get(id);
    if (session && session.revokedAt === null) {
      this.items.set(id, { ...session, revokedAt });
    }
  }

  all(): AdminSession[] {
    return [...this.items.values()];
  }
}

export class InMemoryPortfolioRepository implements PortfolioRepository {
  private items = new Map<string, PortfolioItem>();

  async findById(id: string): Promise<PortfolioItem | null> {
    return this.items.get(id) ?? null;
  }

  async listAll(): Promise<PortfolioItem[]> {
    return [...this.items.values()].sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    );
  }

  async listPublished(options: PortfolioListOptions): Promise<PortfolioPage> {
    const sorted = [...this.items.values()]
      .filter(
        (item) =>
          item.published &&
          (!options.category || item.category === options.category) &&
          (!options.collectionId || item.collectionId === options.collectionId),
      )
      .sort(
        (a, b) =>
          a.createdAt.getTime() - b.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      );
    const start = options.cursor
      ? Math.max(
          0,
          sorted.findIndex((item) => item.id === options.cursor) + 1,
        )
      : 0;
    const items = sorted.slice(start, start + options.limit);
    const hasMore = start + options.limit < sorted.length;
    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]!.id : null,
    };
  }

  async countPublishedByCollection(collectionId: string): Promise<number> {
    return [...this.items.values()].filter(
      (item) => item.published && item.collectionId === collectionId,
    ).length;
  }

  async detachCollection(collectionId: string): Promise<void> {
    for (const item of this.items.values()) {
      if (item.collectionId === collectionId) {
        item.updateDetails({ collectionId: null });
      }
    }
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

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state as Map<string, PortfolioItem>);
  }
}

export class InMemoryPortfolioCollectionRepository
  implements PortfolioCollectionRepository, Snapshotable
{
  private items = new Map<string, PortfolioCollection>();

  async findById(id: string): Promise<PortfolioCollection | null> {
    return this.items.get(id) ?? null;
  }

  async listAll(): Promise<PortfolioCollection[]> {
    return [...this.items.values()].sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    );
  }

  async listPublished(): Promise<PortfolioCollection[]> {
    return (await this.listAll()).filter((collection) => collection.published);
  }

  async save(collection: PortfolioCollection): Promise<void> {
    this.items.set(collection.id, collection);
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }

  seed(...collections: PortfolioCollection[]): void {
    for (const collection of collections) {
      this.items.set(collection.id, collection);
    }
  }

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state as Map<string, PortfolioCollection>);
  }
}

export class InMemoryTestimonialRepository implements TestimonialRepository {
  private items = new Map<string, Testimonial>();

  async findById(id: string): Promise<Testimonial | null> {
    return this.items.get(id) ?? null;
  }

  async listAll(): Promise<Testimonial[]> {
    return [...this.items.values()].sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        b.createdAt.getTime() - a.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    );
  }

  async listPublished(): Promise<Testimonial[]> {
    return (await this.listAll()).filter((item) => item.published);
  }

  async save(item: Testimonial): Promise<void> {
    this.items.set(item.id, item);
  }

  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }

  seed(...items: Testimonial[]): void {
    for (const item of items) {
      this.items.set(item.id, item);
    }
  }

  all(): Testimonial[] {
    return [...this.items.values()];
  }

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = new Map(state as Map<string, Testimonial>);
  }
}

export class InMemorySiteContentRepository
  implements SiteContentRepository, Snapshotable
{
  private item: SiteContent | null = null;

  async get(): Promise<SiteContent | null> {
    return this.item;
  }

  async updateDetails(changes: SiteContentDetailsUpdate, updatedAt: Date): Promise<SiteContent> {
    const content = this.item ?? SiteContent.create({ ...changes, updatedAt });
    if (this.item) content.updateDetails(changes, updatedAt);
    this.item = content;
    return content;
  }

  seed(content: SiteContent): void {
    this.item = content;
  }

  clear(): void {
    this.item = null;
  }

  snapshot(): Map<string, unknown> {
    return new Map([["site", this.item]]);
  }

  restore(state: Map<string, unknown>): void {
    this.item = (state.get("site") as SiteContent | null | undefined) ?? null;
  }
}

export interface InMemoryRepositories {
  quoteRequests: InMemoryQuoteRequestRepository;
  proposals: InMemoryProposalRepository;
  galleries: InMemoryGalleryRepository;
  orders: InMemoryOrderRepository;
  transactions: InMemoryTransactionRepository;
  webhookEvents: InMemoryWebhookEventRepository;
  portfolio: InMemoryPortfolioRepository;
  portfolioCollections: InMemoryPortfolioCollectionRepository;
  testimonials: InMemoryTestimonialRepository;
  siteContent: InMemorySiteContentRepository;
  idempotency: InMemoryIdempotencyStore;
}

export function createInMemoryRepositories(): InMemoryRepositories {
  const orders = new InMemoryOrderRepository();
  return {
    quoteRequests: new InMemoryQuoteRequestRepository(),
    proposals: new InMemoryProposalRepository(),
    galleries: new InMemoryGalleryRepository(() => orders.all()),
    orders,
    transactions: new InMemoryTransactionRepository(() => orders.all()),
    webhookEvents: new InMemoryWebhookEventRepository(),
    portfolio: new InMemoryPortfolioRepository(),
    portfolioCollections: new InMemoryPortfolioCollectionRepository(),
    testimonials: new InMemoryTestimonialRepository(),
    siteContent: new InMemorySiteContentRepository(),
    idempotency: new InMemoryIdempotencyStore(),
  };
}

export class InMemoryUnitOfWork implements UnitOfWorkPort {
  private tail = Promise.resolve();

  constructor(private readonly repositories: InMemoryRepositories) {}

  async run<T>(work: (context: UnitOfWorkContext) => Promise<T>): Promise<T> {
    const preceding = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => { release = resolve; });
    await preceding;
    const entries = Object.values(this.repositories) as unknown as Snapshotable[];
    const snapshots = entries.map((repository) => repository.snapshot());
    try {
      return await work(this.repositories);
    } catch (error) {
      entries.forEach((repository, index) => {
        repository.restore(snapshots[index]!);
      });
      throw error;
    } finally {
      release();
    }
  }
}

export class InMemoryIdempotencyStore implements IdempotencyStorePort, Snapshotable {
  private items = new Map<string, unknown>();

  async tryLock(): Promise<boolean> {
    // O UnitOfWork em memória serializa as transações.
    return true;
  }

  async get<T>(scope: string, key: string): Promise<T | null> {
    const value = this.items.get(`${scope}::${key}`);
    return (value as T | undefined) ?? null;
  }

  async set<T>(scope: string, key: string, value: T): Promise<void> {
    this.items.set(`${scope}::${key}`, value);
  }

  async remove(scope: string, key: string): Promise<void> {
    this.items.delete(`${scope}::${key}`);
  }

  clear(): void {
    this.items.clear();
  }

  snapshot(): Map<string, unknown> {
    return new Map(this.items);
  }

  restore(state: Map<string, unknown>): void {
    this.items = state;
  }
}
