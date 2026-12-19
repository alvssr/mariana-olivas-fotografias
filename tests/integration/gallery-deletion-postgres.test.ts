import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { SignJWT } from "jose";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DELETE as deleteGallery } from "@/app/api/admin/galleries/[id]/route";
import { OrderItem } from "@/domain/entities/order-item";
import { Money } from "@/domain/value-objects/money";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderType } from "@/domain/enums/order-type";
import { getContainer } from "@/infrastructure/composition/container";
import type { Database } from "@/infrastructure/db/database";
import { DrizzleGalleryRepository, DrizzleOrderRepository } from "@/infrastructure/db/repositories";
import * as schema from "@/infrastructure/db/schema";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { aGallery, aPaidOrder, aPhoto, createHarness } from "../support/in-memory";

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

  it.each([GalleryType.PRIVATE, GalleryType.PUBLIC_EVENT])("recusa acesso anônimo, respeita compras e limpa álbum %s após commit", async (type) => {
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
    vi.mocked(getContainer).mockReturnValue({
      ...h, ...h.repositories, galleries, adminAuth: new JwtAdminAuthorization(secret),
      webhookVerifier: { verify: vi.fn() },
      webhookMapper: { normalize: vi.fn() },
    });

    const token = await new SignJWT({ role: "admin" }).setSubject("studio")
      .setExpirationTime("5m").setProtectedHeader({ alg: "HS256" })
      .sign(new TextEncoder().encode(secret));
    const request = (id: string, authorized: boolean) => new Request(
      `https://studio.test/api/admin/galleries/${id}`, {
        method: "DELETE",
        headers: authorized ? { authorization: `Bearer ${token}` } : undefined,
      },
    );

    expect((await deleteGallery(request(removable.id, false))).status).toBe(401);
    expect((await deleteGallery(request(purchased.id, true))).status).toBe(409);
    expect(await galleries.findPhotoById(`purchased-photo-${type}`)).not.toBeNull();
    expect(h.storage.deleted).toEqual([]);

    vi.spyOn(h.storage, "deleteObject").mockImplementation(async (key) => {
      // A consulta ao pool só enxerga a remoção e a fila depois do commit.
      expect(await galleries.findById(removable.id)).toBeNull();
      expect(await galleries.listPendingMediaCleanup(removable.id)).toContain(key);
      h.storage.deleted.push(key);
    });
    expect((await deleteGallery(request(removable.id, true))).status).toBe(200);
    expect(h.storage.deleted).toEqual(expect.arrayContaining([photo.originalKey, photo.previewKey]));
    expect(await galleries.findPhotoById(photo.id)).toBeNull();
    expect(await galleries.listPendingMediaCleanup(removable.id)).toEqual([]);
  });
});
