import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { Gallery } from "@/domain/entities/gallery";
import type { GalleryPhoto } from "@/domain/entities/gallery-photo";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { ALBUM_DELIVERY_WINDOW_MS, planAlbumMediaRemoval } from "@/domain/services/album-delivery";
import type {
  GalleryArchiveOptions,
  GalleryArchiveResult,
  GalleryDeletionResult,
  GalleryRepository,
  PhotoCursorPage,
  PhotoCursorPageOptions,
} from "@/application/ports/gallery.repository";
import type { Database } from "../database";
import {
  galleryFromRow,
  galleryPhotoFromRow,
  galleryPhotoToRow,
  galleryToRow,
} from "../mappers";
import { galleries, galleryMediaCleanup, galleryPhotos, orders } from "../schema";

function publishedGallery(type: GalleryType, now: Date) {
  return and(
    eq(galleries.type, type),
    inArray(galleries.status, [GalleryStatus.READY, GalleryStatus.DELIVERED]),
    or(isNull(galleries.expiresAt), gt(galleries.expiresAt, now)),
  );
}

export class DrizzleGalleryRepository implements GalleryRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string, lock?: "for-purchase"): Promise<Gallery | null> {
    const query = this.db.select().from(galleries).where(eq(galleries.id, id)).limit(1);
    const [row] = await (lock === "for-purchase" ? query.for("share") : query);
    return row ? galleryFromRow(row) : null;
  }

  async listPublic(now: Date): Promise<Gallery[]> {
    const rows = await this.db
      .select()
      .from(galleries)
      .where(publishedGallery(GalleryType.PUBLIC_EVENT, now))
      .orderBy(desc(galleries.createdAt), asc(galleries.id));
    return rows.map(galleryFromRow);
  }

  async hasPublishedPrivateAlbums(now: Date): Promise<boolean> {
    const [row] = await this.db.select({ id: galleries.id }).from(galleries)
      .where(publishedGallery(GalleryType.PRIVATE, now)).limit(1);
    return row !== undefined;
  }

  async findFirstPhotosByGalleryIds(galleryIds: readonly string[]): Promise<GalleryPhoto[]> {
    if (!galleryIds.length) return [];
    const rows = await this.db.selectDistinctOn([galleryPhotos.galleryId]).from(galleryPhotos)
      .where(inArray(galleryPhotos.galleryId, galleryIds))
      .orderBy(asc(galleryPhotos.galleryId), asc(galleryPhotos.displayOrder), asc(galleryPhotos.id));
    return rows.map(galleryPhotoFromRow);
  }

  async listAll(): Promise<Gallery[]> {
    const rows = await this.db
      .select()
      .from(galleries)
      .orderBy(desc(galleries.createdAt), asc(galleries.id));
    return rows.map(galleryFromRow);
  }

  async countPhotos(galleryId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(galleryPhotos)
      .where(
        and(
          eq(galleryPhotos.galleryId, galleryId),
          eq(galleryPhotos.mediaType, GalleryMediaType.PHOTO),
          isNotNull(galleryPhotos.previewKey),
        ),
      );
    return row?.total ?? 0;
  }

  async countVideos(galleryId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(galleryPhotos)
      .where(and(
        eq(galleryPhotos.galleryId, galleryId),
        eq(galleryPhotos.mediaType, GalleryMediaType.VIDEO),
      ));
    return row?.total ?? 0;
  }

  async findPhotoById(photoId: string): Promise<GalleryPhoto | null> {
    const [row] = await this.db
      .select()
      .from(galleryPhotos)
      .where(eq(galleryPhotos.id, photoId))
      .limit(1);
    return row ? galleryPhotoFromRow(row) : null;
  }

  async findPhotosByIds(photoIds: readonly string[]): Promise<GalleryPhoto[]> {
    if (!photoIds.length) return [];
    const rows = await this.db.select().from(galleryPhotos)
      .where(inArray(galleryPhotos.id, photoIds));
    return rows.map(galleryPhotoFromRow);
  }

  async findPhotosByGalleryId(
    galleryId: string,
    photoIds?: readonly string[],
  ): Promise<GalleryPhoto[]> {
    if (photoIds && photoIds.length === 0) {
      return [];
    }
    const where = photoIds
      ? and(
          eq(galleryPhotos.galleryId, galleryId),
          inArray(galleryPhotos.id, [...photoIds]),
        )
      : eq(galleryPhotos.galleryId, galleryId);

    const rows = await this.db
      .select()
      .from(galleryPhotos)
      .where(where)
      .orderBy(asc(galleryPhotos.displayOrder), asc(galleryPhotos.id));
    return rows.map(galleryPhotoFromRow);
  }

  async listPhotos(
    galleryId: string,
    options: PhotoCursorPageOptions,
  ): Promise<PhotoCursorPage> {
    const album = eq(galleryPhotos.galleryId, galleryId);
    const delivery = options.delivery;
    const galleryCondition = delivery ? and(album, eq(galleryPhotos.paid, true), sql`exists (
      select 1 from ${orders} where ${orders.id} = ${galleryPhotos.orderId}
      and (${orders.galleryId} = ${galleryId} or
        (${orders.galleryId} is null and ${orders.type} = ${OrderType.ALBUM} and ${orders.photoIds} ? ${galleryPhotos.id}))
      and ${inArray(orders.status, [OrderStatus.PAID, OrderStatus.DELIVERED])} and ${orders.disputedAt} is null
      and (${delivery.closedAt.getTime() > delivery.now.getTime() - ALBUM_DELIVERY_WINDOW_MS}
        or ${orders.paidAt} > ${new Date(delivery.now.getTime() - ALBUM_DELIVERY_WINDOW_MS)})
    )`) : album;
    let where = galleryCondition;

    if (options.cursor) {
      const [cursor] = await this.db
        .select({
          id: galleryPhotos.id,
          displayOrder: galleryPhotos.displayOrder,
        })
        .from(galleryPhotos)
        .where(and(album, eq(galleryPhotos.id, options.cursor)))
        .limit(1);

      if (cursor) {
        where = and(
          galleryCondition,
          or(
            gt(galleryPhotos.displayOrder, cursor.displayOrder),
            and(
              eq(galleryPhotos.displayOrder, cursor.displayOrder),
              gt(galleryPhotos.id, cursor.id),
            ),
          ),
        );
      }
    }

    const rows = await this.db
      .select()
      .from(galleryPhotos)
      .where(where)
      .orderBy(asc(galleryPhotos.displayOrder), asc(galleryPhotos.id))
      .limit(options.limit + 1);

    const hasMore = rows.length > options.limit;
    const page = rows.slice(0, options.limit);
    return {
      items: page.map(galleryPhotoFromRow),
      nextCursor: hasMore ? page[page.length - 1]!.id : null,
    };
  }

  async save(gallery: Gallery): Promise<void> {
    const row = galleryToRow(gallery);
    const saved = await this.db
      .insert(galleries)
      .values(row)
      .onConflictDoUpdate({
        target: galleries.id,
        setWhere: notInArray(galleries.status, [GalleryStatus.ARCHIVED]),
        set: {
          type: row.type,
          title: row.title,
          status: row.status,
          pinHash: row.pinHash,
          includedPhotos: row.includedPhotos,
          includedVideos: row.includedVideos,
          discountMinQuantity: row.discountMinQuantity,
          discountPercent: row.discountPercent,
          photoPriceCents: row.photoPriceCents,
          videoPriceCents: row.videoPriceCents,
          coverPhotoId: row.coverPhotoId,
          createdAt: row.createdAt,
          deliveredAt: row.deliveredAt,
          expiresAt: row.expiresAt,
        },
      }).returning({ id: galleries.id });
    if (!saved.length) throw new BusinessRuleError("Álbum arquivado não pode ser alterado.");
  }

  async savePhotos(photos: readonly GalleryPhoto[], uploadExpiresAt?: Date): Promise<void> {
    if (!photos.length) return;
    const rowsById = new Map<string, ReturnType<typeof galleryPhotoToRow>>();
    for (const photo of photos) {
      const row = galleryPhotoToRow(photo);
      const first = rowsById.get(row.id);
      // IDs repetidos mantêm o estado da primeira inserção e os metadados mais recentes.
      rowsById.set(row.id, first ? {
        ...row,
        selected: first.selected,
        paid: first.paid,
        includedInPackage: first.includedInPackage,
        orderId: first.orderId,
      } : row);
    }

    await this.db
      .insert(galleryPhotos)
      .values([...rowsById.values()].map((row) => ({ ...row, uploadExpiresAt })))
      .onConflictDoUpdate({
        target: galleryPhotos.id,
        set: {
          galleryId: sql`excluded.gallery_id`,
          fileName: sql`excluded.file_name`,
          mediaType: sql`excluded.media_type`,
          originalKey: sql`excluded.original_key`,
          previewKey: sql`excluded.preview_key`,
          width: sql`excluded.width`,
          height: sql`excluded.height`,
          displayOrder: sql`excluded.display_order`,
        },
      });
  }

  async savePhotoPreviews(
    galleryId: string,
    previews: readonly { id: string; originalKey: string; previewKey: string }[],
    now: Date,
  ): Promise<number> {
    const gallery = await this.findById(galleryId, "for-purchase");
    const active = gallery && !gallery.isExpired(now);
    let saved = 0;
    const orphaned = [];
    // Lock photo rows in the same order across concurrent batches.
    for (const { id, originalKey, previewKey } of [...previews].sort((a, b) => a.id.localeCompare(b.id))) {
      const rows = active && await this.db.update(galleryPhotos).set({ previewKey }).where(and(
        eq(galleryPhotos.galleryId, galleryId),
        eq(galleryPhotos.id, id),
        eq(galleryPhotos.originalKey, originalKey),
        eq(galleryPhotos.mediaType, GalleryMediaType.PHOTO),
        isNull(galleryPhotos.previewKey),
      )).returning({ id: galleryPhotos.id });
      if (rows && rows.length) saved += 1;
      else orphaned.push({ galleryId, objectKey: previewKey });
    }
    if (orphaned.length) await this.db.insert(galleryMediaCleanup).values(orphaned).onConflictDoNothing();
    return saved;
  }

  deletePhotos(galleryId: string, photoIds: readonly string[]): Promise<GalleryDeletionResult> {
    return this.deleteMedia(galleryId, photoIds);
  }

  /** Arquiva sob o mesmo bloqueio que protege novos pedidos e enfileira só mídias elegíveis. */
  archiveGallery(galleryId: string, options: GalleryArchiveOptions): Promise<GalleryArchiveResult> {
    return this.db.transaction<GalleryArchiveResult>(async (tx) => {
      const galleryQuery = tx.select().from(galleries).where(eq(galleries.id, galleryId));
      const [gallery] = await (options.dryRun ? galleryQuery : galleryQuery.for("update"));
      if (!gallery) return { status: "gallery-not-found" };
      const { now, dryRun, expiredOnly, confirmedOrderCount } = options;
      if (expiredOnly && (!gallery.expiresAt || gallery.expiresAt > now)) return { status: "not-expired" };
      const closedAt = gallery.expiresAt && gallery.expiresAt < now ? gallery.expiresAt : now;
      const newlyArchived = gallery.status !== GalleryStatus.ARCHIVED;
      const photoQuery = tx.select().from(galleryPhotos).where(eq(galleryPhotos.galleryId, galleryId))
        .orderBy(asc(galleryPhotos.id));
      const photos = await (dryRun ? photoQuery : photoQuery.for("update"));
      const linkedOrders = await tx.select({
        id: orders.id, status: orders.status, paidAt: orders.paidAt, photoIds: orders.photoIds,
      }).from(orders).where(or(
        eq(orders.galleryId, galleryId),
        sql`exists (
          select 1 from ${galleryPhotos}
          where ${galleryPhotos.galleryId} = ${galleryId}
            and (${galleryPhotos.orderId} = ${orders.id}
              or (${orders.galleryId} is null and ${orders.photoIds} ? ${galleryPhotos.id}))
        )`,
      ));
      const removable = planAlbumMediaRemoval(photos, linkedOrders.map((order) => ({
        ...order, status: order.status as OrderStatus,
      })), closedAt, now);
      const linkedOrderCount = linkedOrders.length;
      const retainedPhotoCount = photos.length - removable.length;
      if (!dryRun && !expiredOnly && newlyArchived && (linkedOrderCount || retainedPhotoCount) &&
          confirmedOrderCount !== linkedOrderCount) return { status: "confirmation-required" };

      if (!dryRun) {
        const removedIds = new Set(removable.map(({ id }) => id));
        if (newlyArchived) {
          await tx.update(galleries).set({ status: GalleryStatus.ARCHIVED, expiresAt: closedAt, coverPhotoId: null })
            .where(eq(galleries.id, galleryId));
        }
        const retainedKeys = new Set(photos.filter(({ id }) => !removedIds.has(id))
          .flatMap(({ originalKey, previewKey }) => previewKey ? [originalKey, previewKey] : [originalKey]));
        await this.queueMediaCleanup(tx, galleryId, removable, retainedKeys);
        const ids = [...removedIds];
        for (let offset = 0; offset < ids.length; offset += 500) {
          await tx.delete(galleryPhotos).where(inArray(galleryPhotos.id, ids.slice(offset, offset + 500)));
        }
      }
      return { status: "archived", title: gallery.title, linkedOrderCount, retainedPhotoCount, newlyArchived,
        removedPhotoCount: removable.length };
    }, { isolationLevel: "read committed" });
  }

  async listGalleryCleanupIds(now: Date): Promise<string[]> {
    const candidates = await this.db.select({ id: galleries.id }).from(galleries).where(and(
      lte(galleries.expiresAt, now),
      or(
        notInArray(galleries.status, [GalleryStatus.ARCHIVED]),
        sql`exists (select 1 from ${galleryPhotos} where ${galleryPhotos.galleryId} = ${galleries.id})`,
      ),
    )).union(this.db.select({ id: galleryMediaCleanup.galleryId }).from(galleryMediaCleanup)
      .where(or(isNull(galleryMediaCleanup.notBefore), lte(galleryMediaCleanup.notBefore, now))));
    return candidates.map(({ id }) => id);
  }

  private async queueMediaCleanup(
    tx: Database, galleryId: string,
    photos: readonly { originalKey: string; previewKey: string | null; uploadExpiresAt: Date | null }[],
    retainedKeys: ReadonlySet<string> = new Set(),
  ): Promise<void> {
    const entries = new Map<string, Date | null>();
    for (const photo of photos) {
      // Evita remover um original enquanto o PUT assinado ainda pode ser usado.
      if (!retainedKeys.has(photo.originalKey)) {
        const previous = entries.get(photo.originalKey);
        entries.set(photo.originalKey, previous && (!photo.uploadExpiresAt || previous > photo.uploadExpiresAt)
          ? previous : photo.uploadExpiresAt);
      }
      if (photo.previewKey && !retainedKeys.has(photo.previewKey) && !entries.has(photo.previewKey)) {
        entries.set(photo.previewKey, null);
      }
    }
    const queued = [...entries].map(([objectKey, notBefore]) => ({ galleryId, objectKey, notBefore }));
    for (let offset = 0; offset < queued.length; offset += 500) {
      await tx.insert(galleryMediaCleanup).values(queued.slice(offset, offset + 500)).onConflictDoNothing();
    }
  }

  private deleteMedia(galleryId: string, photoIds: readonly string[]): Promise<GalleryDeletionResult> {
    return this.db.transaction<GalleryDeletionResult>(async (tx) => {
      const [gallery] = await tx
        .select({ title: galleries.title })
        .from(galleries)
        .where(eq(galleries.id, galleryId))
        .for("update");
      if (!gallery) return { status: "gallery-not-found" };

      const selection = and(
        eq(galleryPhotos.galleryId, galleryId),
        inArray(galleryPhotos.id, photoIds),
      );
      const photos = await tx
        .select({
          id: galleryPhotos.id,
          paid: galleryPhotos.paid,
          includedInPackage: galleryPhotos.includedInPackage,
          orderId: galleryPhotos.orderId,
          originalKey: galleryPhotos.originalKey,
          previewKey: galleryPhotos.previewKey,
          uploadExpiresAt: galleryPhotos.uploadExpiresAt,
        })
        .from(galleryPhotos)
        .where(selection)
        .orderBy(asc(galleryPhotos.id))
        .for("update");

      if (photos.length !== photoIds.length) return { status: "media-not-found" };
      if (photos.some((photo) =>
        photo.paid || photo.orderId !== null || photo.includedInPackage,
      )) {
        return { status: "conflict" };
      }

      // Purchase rights stored on orders survive changes to album metadata.
      // The shared gallery lock on purchase serializes the order insert.
      if (photos.length > 0) {
        const [order] = await tx.select({ id: orders.id }).from(orders).where(and(
          or(eq(orders.galleryId, galleryId), isNull(orders.galleryId)),
          eq(orders.type, OrderType.ALBUM),
          notInArray(orders.status, [OrderStatus.CANCELLED, OrderStatus.REFUNDED]),
          sql`exists (
            select 1 from ${galleryPhotos}
            where ${selection} and ${orders.photoIds} ? ${galleryPhotos.id}
          )`,
        )).limit(1);
        if (order) return { status: "conflict" };
      }

      await this.queueMediaCleanup(tx, galleryId, photos);

      await tx.delete(galleryPhotos).where(selection);
      return { status: "deleted", title: gallery.title, removedPhotoCount: photos.length };
    }, { isolationLevel: "read committed" });
  }

  async listPendingMediaCleanup(galleryId: string, now = new Date()): Promise<string[]> {
    const rows = await this.db.select({ key: galleryMediaCleanup.objectKey })
      .from(galleryMediaCleanup)
      .where(and(eq(galleryMediaCleanup.galleryId, galleryId),
        or(isNull(galleryMediaCleanup.notBefore), lte(galleryMediaCleanup.notBefore, now))));
    return rows.map((row) => row.key);
  }

  async acknowledgeMediaCleanup(galleryId: string, keys: readonly string[]): Promise<void> {
    await this.db.delete(galleryMediaCleanup).where(and(
      eq(galleryMediaCleanup.galleryId, galleryId),
      inArray(galleryMediaCleanup.objectKey, keys),
    ));
  }

  async markPhotosSelected(galleryId: string, photoIds: readonly string[]): Promise<void> {
    await this.db.update(galleryPhotos)
      .set({ selected: true })
      .where(and(eq(galleryPhotos.galleryId, galleryId), inArray(galleryPhotos.id, [...photoIds])));
  }

  async countIncludedPhotos(galleryId: string): Promise<number> {
    // Pedidos mistos legados listavam também as inclusas; as quantidades
    // cobradas nos itens permitem recuperar a parcela que ocupou a cota.
    const result = await this.db.execute<{ total: string }>(sql`
      SELECT
        (SELECT count(*) FROM gallery_photos WHERE gallery_id = ${galleryId} AND included_in_package AND media_type = 'PHOTO')
        + COALESCE(SUM(GREATEST(0,
          (SELECT count(*) FROM gallery_photos AS photo WHERE photo.order_id = legacy.id)
          - (SELECT COALESCE(SUM(quantity), 0) FROM order_items WHERE order_id = legacy.id)
        )), 0) AS total
      FROM orders AS legacy
      WHERE legacy.gallery_id = ${galleryId} AND legacy.type = 'EXTRA_PHOTOS'
        AND legacy.status NOT IN ('REFUNDED', 'CANCELLED')
    `);
    return Number(result.rows[0]?.total ?? 0);
  }

  async countIncludedVideos(galleryId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(galleryPhotos)
      .where(and(
        eq(galleryPhotos.galleryId, galleryId),
        eq(galleryPhotos.mediaType, GalleryMediaType.VIDEO),
        eq(galleryPhotos.includedInPackage, true),
      ));
    return row?.total ?? 0;
  }

  private lockPhotos(photoIds: readonly string[]) {
    return this.db.select().from(galleryPhotos)
      .where(inArray(galleryPhotos.id, [...photoIds]))
      .orderBy(asc(galleryPhotos.id)).for("update");
  }

  async grantIncludedPhotos(galleryId: string, photoIds: readonly string[]): Promise<boolean> {
    if (!photoIds.length) return true;
    const photos = await this.lockPhotos(photoIds);
    if (photos.length !== photoIds.length ||
      photos.some((photo) => photo.galleryId !== galleryId || photo.paid || photo.orderId)) return false;
    await this.db.update(galleryPhotos).set({ includedInPackage: true, selected: true })
      .where(inArray(galleryPhotos.id, [...photoIds]));
    return true;
  }

  private async assignOrderPhotos(galleryId: string | null, photoIds: readonly string[], orderId: string, paid: boolean) {
    if (!photoIds.length) return true;
    const photos = await this.lockPhotos(photoIds);
    if ((!paid && photos.length !== photoIds.length) || photos.some((photo) =>
      photo.galleryId !== galleryId || photo.includedInPackage || (!paid && photo.paid) ||
      (photo.orderId !== null && photo.orderId !== orderId))) return false;
    await this.db.update(galleryPhotos).set(paid ? { orderId, paid: true, selected: true } : { orderId })
      .where(inArray(galleryPhotos.id, [...photoIds]));
    return true;
  }

  reservePhotos(galleryId: string, photoIds: readonly string[], orderId: string): Promise<boolean> {
    return this.assignOrderPhotos(galleryId, photoIds, orderId, false);
  }

  async confirmPhotoPurchase(galleryId: string | null, photoIds: readonly string[], orderId: string): Promise<boolean> {
    if (galleryId === null && photoIds.length > 0) {
      const reserved = and(eq(galleryPhotos.orderId, orderId), inArray(galleryPhotos.id, photoIds));
      await this.db.select({ id: galleryPhotos.id }).from(galleryPhotos).where(reserved)
        .orderBy(asc(galleryPhotos.id)).for("update");
      await this.db.update(galleryPhotos).set({ paid: true, selected: true }).where(reserved);
      return true;
    }
    return this.assignOrderPhotos(galleryId, photoIds, orderId, true);
  }

  async releaseOrderPhotos(orderId: string): Promise<void> {
    await this.db.select({ id: galleryPhotos.id }).from(galleryPhotos)
      .where(eq(galleryPhotos.orderId, orderId)).orderBy(asc(galleryPhotos.id)).for("update");
    await this.db.update(galleryPhotos).set({ orderId: null, paid: false, selected: false })
      .where(eq(galleryPhotos.orderId, orderId));
  }
}
