import { and, asc, count, desc, eq, gt, inArray, or } from "drizzle-orm";
import type { Gallery } from "@/domain/entities/gallery";
import type { GalleryPhoto } from "@/domain/entities/gallery-photo";
import { GalleryStatus } from "@/domain/enums/gallery-status";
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
      .where(eq(galleryPhotos.galleryId, galleryId));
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
          extraPhotoUnitPriceCents: row.extraPhotoUnitPriceCents,
          createdAt: row.createdAt,
          deliveredAt: row.deliveredAt,
          expiresAt: row.expiresAt,
        },
      });
  }

  async savePhotos(photos: readonly GalleryPhoto[]): Promise<void> {
    for (const photo of photos) {
      const row = galleryPhotoToRow(photo);
      await this.db
        .insert(galleryPhotos)
        .values(row)
        .onConflictDoUpdate({
          target: galleryPhotos.id,
          set: {
            galleryId: row.galleryId,
            fileName: row.fileName,
            originalKey: row.originalKey,
            previewKey: row.previewKey,
            width: row.width,
            height: row.height,
            selected: row.selected,
            paid: row.paid,
            orderId: row.orderId,
            displayOrder: row.displayOrder,
          },
        });
    }
  }
}
