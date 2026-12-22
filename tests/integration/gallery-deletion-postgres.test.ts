import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DELETE as deleteGallery } from "@/app/api/admin/galleries/[id]/route";
import { OrderItem } from "@/domain/entities/order-item";
import { Money } from "@/domain/value-objects/money";
import { GalleryType } from "@/domain/enums/gallery-type";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { OrderType } from "@/domain/enums/order-type";
import { getContainer } from "@/infrastructure/composition/container";
import type { Database } from "@/infrastructure/db/database";
import { DrizzleGalleryRepository, DrizzleOrderRepository } from "@/infrastructure/db/repositories";
import * as schema from "@/infrastructure/db/schema";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { aGallery, aPaidOrder, aPhoto, createHarness, InMemoryAdminSessionRepository } from "../support/in-memory";

vi.mock("@/infrastructure/composition/container", () => ({ getContainer: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));

const connectionString = process.env.TEST_DATABASE_URL;

describe.runIf(Boolean(connectionString))("DELETE de álbum com PostgreSQL", () => {
  const namespace = `gallery_deletion_${randomUUID().replaceAll("-", "")}`;
  const secret = randomUUID();
  let pool: Pool | undefined;
  let db: Database;
  let galleries: DrizzleGalleryRepository;

  beforeAll(async () => {
    pool = new Pool({ connectionString, options: `-c search_path=${namespace}` });
    await pool.query(`CREATE SCHEMA "${namespace}"`);
    const directory = new URL("../../drizzle/", import.meta.url);
    const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files) {
      await pool.query(await readFile(new URL(file, directory), "utf8"));
    }
    db = drizzle(pool, { schema });
    galleries = new DrizzleGalleryRepository(db);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await pool.query(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`);
    } finally {
      await pool.end();
    }
  });

  it.each([GalleryType.PRIVATE, GalleryType.PUBLIC_EVENT])("arquiva álbum %s após confirmar as compras e só limpa depois do commit", async (type) => {
    const h = createHarness();
    const purchased = aGallery({ id: `purchased-${type}`, type });
    const removable = aGallery({ id: `removable-${type}`, type });
    const photo = aPhoto({
      id: `removable-photo-${type}`,
      galleryId: removable.id,
      includedInPackage: type === GalleryType.PRIVATE,
      originalKey: "galleries/removable/originals/photo.jpg",
      previewKey: "galleries/removable/previews/photo.jpg",
    });
    await galleries.save(purchased);
    await galleries.save(removable);
    await galleries.savePhotos([
      aPhoto({ id: `purchased-photo-${type}`, galleryId: purchased.id }),
      photo,
    ]);
    await new DrizzleOrderRepository(db).save(aPaidOrder({
      id: `order-${type}`,
      items: [OrderItem.create({
        id: `item-${type}`, description: "Foto", unitPrice: Money.fromCents(2500), quantity: 1,
      })],
      type: OrderType.ALBUM, galleryId: purchased.id, photoIds: [`purchased-photo-${type}`],
    }));
    const adminAuth = new JwtAdminAuthorization(secret, new InMemoryAdminSessionRepository(), {
      now: h.now,
    });
    vi.mocked(getContainer).mockReturnValue({
      ...h, ...h.repositories, galleries, adminAuth,
      webhookVerifier: { verify: vi.fn() },
      webhookMapper: { normalize: vi.fn() },
    });

    const token = (await adminAuth.issueSession("studio", 300)).token;
    const request = (id: string, authorized: boolean, confirmedOrderCount?: number) => new Request(
      `https://studio.test/api/admin/galleries/${id}`, {
        method: "DELETE",
        headers: authorized ? { authorization: `Bearer ${token}` } : undefined,
        body: confirmedOrderCount === undefined ? undefined : JSON.stringify({ confirmedOrderCount }),
      },
    );

    expect((await deleteGallery(request(removable.id, false))).status).toBe(401);
    expect((await deleteGallery(request(purchased.id, true))).status).toBe(409);
    expect(await galleries.findPhotoById(`purchased-photo-${type}`)).not.toBeNull();
    expect(h.storage.deleted).toEqual([]);
    expect((await deleteGallery(request(purchased.id, true, 1))).status).toBe(200);
    expect((await galleries.findById(purchased.id))?.status).toBe(GalleryStatus.ARCHIVED);
    expect(await galleries.findPhotoById(`purchased-photo-${type}`)).not.toBeNull();
    expect((await new DrizzleOrderRepository(db).findById(`order-${type}`))?.total.toCents()).toBe(2500);

    vi.spyOn(h.storage, "deleteObject").mockImplementation(async (key) => {
      // A consulta ao pool só enxerga a remoção e a fila depois do commit.
      expect((await galleries.findById(removable.id))?.status).toBe(GalleryStatus.ARCHIVED);
      expect(await galleries.listPendingMediaCleanup(removable.id)).toContain(key);
      h.storage.deleted.push(key);
    });
    expect((await deleteGallery(request(removable.id, true))).status).toBe(200);
    expect(h.storage.deleted).toEqual(expect.arrayContaining([photo.originalKey, photo.previewKey]));
    expect(await galleries.findPhotoById(photo.id)).toBeNull();
    expect(await galleries.listPendingMediaCleanup(removable.id)).toEqual([]);
  });

  it("posterga a limpeza do original até expirar o upload assinado", async () => {
    const h = createHarness();
    const gallery = aGallery({ id: "queued-upload", expiresAt: h.now() });
    const photo = aPhoto({ id: "queued-photo", galleryId: gallery.id });
    const uploadExpiresAt = new Date(h.now().getTime() + 60_000);
    await galleries.save(gallery);
    await galleries.savePhotos([photo], uploadExpiresAt);
    expect((await galleries.archiveGallery(gallery.id, { dryRun: false, expiredOnly: true, now: h.now() })))
      .toMatchObject({ status: "archived", removedPhotoCount: 1 });
    expect(await galleries.listPendingMediaCleanup(gallery.id, h.now())).toEqual([photo.previewKey]);
    await galleries.acknowledgeMediaCleanup(gallery.id, [photo.previewKey!]);
    expect(await galleries.listGalleryCleanupIds(h.now())).not.toContain(gallery.id);
    expect(await galleries.listGalleryCleanupIds(uploadExpiresAt)).toContain(gallery.id);
    expect(await galleries.listPendingMediaCleanup(gallery.id, uploadExpiresAt)).toEqual([photo.originalKey]);
  });
});
