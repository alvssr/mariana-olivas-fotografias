import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import { envSchema } from "../config/env";
import { ScryptHasher } from "../security/scrypt-hasher";
import { galleries, galleryPhotos, orders, orderItems, portfolioItems } from "./schema";

async function seed() {
  const env = envSchema.pick({ DATABASE_URL: true }).extend({
    NODE_ENV: z.literal("development").default("development"),
  }).parse(process.env);
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  try {
    const createdAt = new Date();
    const galleryId = "demo-private";
    const pinHash = await new ScryptHasher().hash("246810");
    await drizzle(pool).transaction(async (tx) => {
      await tx.insert(galleries).values({
        id: galleryId, title: "Ensaio de família", type: "PRIVATE", status: "DELIVERED",
        pinHash, includedPhotos: 2, photoPriceCents: 2500,
        createdAt, deliveredAt: createdAt,
      }).onConflictDoNothing();

      for (const [index, category] of ["Família", "Casamento"].entries()) {
        const id = `demo-${index + 1}`;
        const paid = index === 0;
        const photoId = `${id}-photo`;
        const orderId = `${id}-order`;
        const imageUrl = `https://example.com/portfolio/${id}.jpg`;
        await tx.insert(portfolioItems).values({
          id, category, title: `Ensaio de ${category}`, published: true, createdAt,
          imageUrl, images: [imageUrl],
        }).onConflictDoNothing();
        await tx.insert(orders).values({
          id: orderId, type: "PACKAGE", status: paid ? "PAID" : "AWAITING_PAYMENT",
          clientEmail: "demo@example.com", galleryId, photoIds: [photoId],
          paymentMethod: "PIX", createdAt, paidAt: paid ? createdAt : null,
        }).onConflictDoNothing();
        await tx.insert(orderItems).values({
          id: `${id}-item`, orderId, description: `Pacote ${category}`,
          unitPriceCents: paid ? 45000 : 150000, quantity: 1,
        }).onConflictDoNothing();
        await tx.insert(galleryPhotos).values({
          id: photoId, galleryId, fileName: `${id}.jpg`, displayOrder: index,
          originalKey: `galleries/${galleryId}/originals/${id}.jpg`,
          previewKey: `galleries/${galleryId}/previews/${id}.jpg`,
          width: 4000, height: 3000, selected: true, paid, orderId,
        }).onConflictDoNothing();
      }

      const publicGalleries = [
        { id: "demo-public", title: "Vernissage Pinheiros" },
        { id: "demo-public-jantar", title: "Jantar Beneficente" },
      ];
      for (const gallery of publicGalleries) {
        await tx.insert(galleries).values({
          id: gallery.id, title: gallery.title, type: "PUBLIC_EVENT", status: "READY",
          includedPhotos: 0, photoPriceCents: 4500, createdAt,
        }).onConflictDoNothing();
        for (const index of [0, 1, 2]) {
          const id = `${gallery.id}-photo-${index + 1}`;
          await tx.insert(galleryPhotos).values({
            id, galleryId: gallery.id, fileName: `${id}.jpg`, displayOrder: index,
            originalKey: `galleries/${gallery.id}/originals/${id}.jpg`,
            previewKey: `galleries/${gallery.id}/previews/${id}.jpg`,
            width: 4000, height: 3000, selected: false, paid: false,
          }).onConflictDoNothing();
        }
      }
    });
  } finally {
    await pool.end();
  }
}

seed().catch(() => {
  console.error("Falha no seed. Confira o ambiente de desenvolvimento, DATABASE_URL e o schema.");
  process.exitCode = 1;
});
