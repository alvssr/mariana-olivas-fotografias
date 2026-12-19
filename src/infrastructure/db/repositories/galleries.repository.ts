import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  or,
  sql,
} from "drizzle-orm";
import type { Gallery } from "@/domain/entities/gallery";
import type { GalleryPhoto } from "@/domain/entities/gallery-photo";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryType } from "@/domain/enums/gallery-type";
import type {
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
import { galleries, galleryPhotos } from "../schema";

export class DrizzleGalleryRepository implements GalleryRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<Gallery | null> {
    const [row] = await this.db
      .select()
      .from(galleries)
      .where(eq(galleries.id, id))
      .limit(1);
    return row ? galleryFromRow(row) : null;
  }

  async listPublic(): Promise<Gallery[]> {
    const rows = await this.db
      .select()
      .from(galleries)
      .where(
        and(
          eq(galleries.type, GalleryType.PUBLIC_EVENT),
          inArray(galleries.status, [
            GalleryStatus.READY,
            GalleryStatus.DELIVERED,
          ]),
        ),
      )
      .orderBy(desc(galleries.createdAt), asc(galleries.id));
    return rows.map(galleryFromRow);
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
    const galleryCondition = eq(galleryPhotos.galleryId, galleryId);
    let where: typeof galleryCondition | undefined = galleryCondition;

    if (options.cursor) {
      const [cursor] = await this.db
        .select({
          id: galleryPhotos.id,
          displayOrder: galleryPhotos.displayOrder,
        })
        .from(galleryPhotos)
        .where(and(galleryCondition, eq(galleryPhotos.id, options.cursor)))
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
    await this.db
      .insert(galleries)
      .values(row)
      .onConflictDoUpdate({
        target: galleries.id,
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
      });
  }

  async savePhotos(photos: readonly GalleryPhoto[]): Promise<void> {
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
      .values([...rowsById.values()])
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

  async deletePhotos(galleryId: string, photoIds: readonly string[]): Promise<boolean> {
    if (photoIds.length === 0) return true;
    return this.db.transaction(async (tx) => {
      const photos = await tx.select({
        id: galleryPhotos.id,
        paid: galleryPhotos.paid,
        includedInPackage: galleryPhotos.includedInPackage,
        orderId: galleryPhotos.orderId,
      }).from(galleryPhotos)
        .where(and(
          eq(galleryPhotos.galleryId, galleryId),
          inArray(galleryPhotos.id, [...photoIds]),
        ))
        .orderBy(asc(galleryPhotos.id))
        .for("update");
      if (photos.length !== photoIds.length || photos.some((photo) =>
        photo.paid || photo.includedInPackage || photo.orderId !== null,
      )) return false;
      await tx.delete(galleryPhotos).where(and(
        eq(galleryPhotos.galleryId, galleryId),
        inArray(galleryPhotos.id, [...photoIds]),
      ));
      return true;
    });
  }

  async deleteGallery(galleryId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [gallery] = await tx
        .select({ id: galleries.id })
        .from(galleries)
        .where(eq(galleries.id, galleryId))
        .limit(1)
        .for("update");
      if (!gallery) return false;

      const photos = await tx
        .select({
          id: galleryPhotos.id,
          paid: galleryPhotos.paid,
          includedInPackage: galleryPhotos.includedInPackage,
          orderId: galleryPhotos.orderId,
        })
        .from(galleryPhotos)
        .where(eq(galleryPhotos.galleryId, galleryId))
        .orderBy(asc(galleryPhotos.id))
        .for("update");
      if (
        photos.some(
          (photo) =>
            photo.paid || photo.includedInPackage || photo.orderId !== null,
        )
      ) {
        return false;
      }

      await tx
        .delete(galleryPhotos)
        .where(eq(galleryPhotos.galleryId, galleryId));
      await tx.delete(galleries).where(eq(galleries.id, galleryId));
      return true;
    });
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

  confirmPhotoPurchase(galleryId: string | null, photoIds: readonly string[], orderId: string): Promise<boolean> {
    return this.assignOrderPhotos(galleryId, photoIds, orderId, true);
  }

  async releaseOrderPhotos(orderId: string): Promise<void> {
    await this.db.select({ id: galleryPhotos.id }).from(galleryPhotos)
      .where(eq(galleryPhotos.orderId, orderId)).orderBy(asc(galleryPhotos.id)).for("update");
    await this.db.update(galleryPhotos).set({ orderId: null, paid: false, selected: false })
      .where(eq(galleryPhotos.orderId, orderId));
  }
}
