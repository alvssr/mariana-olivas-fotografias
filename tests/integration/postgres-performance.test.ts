import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GetFinancialDashboardUseCase } from "@/application/use-cases/admin/get-financial-dashboard.use-case";
import { OrderItem } from "@/domain/entities/order-item";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { Money } from "@/domain/value-objects/money";
import type { Database } from "@/infrastructure/db/database";
import {
  DrizzleGalleryRepository,
  DrizzleOrderRepository,
  DrizzlePortfolioRepository,
  DrizzleTransactionRepository,
  DrizzleWebhookEventRepository,
} from "@/infrastructure/db/repositories";
import * as schema from "@/infrastructure/db/schema";
import {
  aGallery, anOrder, aPaidOrder, aPhoto, aPortfolioItem, aTransaction, FakeLogger, FIXED_NOW,
} from "../support/in-memory";

const connectionString = process.env.TEST_DATABASE_URL;

describe.runIf(Boolean(connectionString))("Repositórios e migrações PostgreSQL", () => {
  let client: Client;
  let db: Database;

  beforeAll(async () => {
    client = new Client({ connectionString });
    await client.connect();
    const namespace = `block8_${randomUUID().replaceAll("-", "")}`;
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA ${namespace}`);
    await client.query(`SET LOCAL search_path TO ${namespace}`);
    const directory = new URL("../../drizzle/", import.meta.url);
    const migrations = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
    for (const migration of migrations) {
      // The legacy purchase test applies this data migration after seeding.
      if (migration === "0003_public_photo_rights_by_order.sql") continue;
      const sql = await readFile(new URL(migration, directory), "utf8");
      // Keep the test-owned transaction when a migration includes its own boundaries.
      await client.query(sql.replace(/^(?:BEGIN|COMMIT);[ \t]*\r?$/gm, ""));
    }
    const namespaceCheck = await client.query<{ name: string }>("select current_schema() as name");
    expect(namespaceCheck.rows[0]?.name).toBe(namespace);
    db = drizzle(client, { schema });
  });

  afterAll(async () => {
    // O encerramento da conexão desfaz a transação e descarta o schema de teste.
    await client?.end();
  });

  it("pagina todos os itens com a mesma data, inclusive com precisão de microssegundos", async () => {
    const portfolio = new DrizzlePortfolioRepository(db);
    for (const id of ["portfolio-b", "portfolio-c", "portfolio-a"]) {
      await portfolio.save(aPortfolioItem({ id }));
    }
    await portfolio.save(aPortfolioItem({ id: "portfolio-hidden", published: false }));
    await client.query(
      "update portfolio_items set created_at = $1 where id in ('portfolio-a', 'portfolio-b')",
      ["2026-05-01T12:00:00.000123Z"],
    );
    await client.query("update portfolio_items set created_at = $1 where id = 'portfolio-c'", [
      "2026-05-01T12:00:00.000500Z",
    ]);

    const first = await portfolio.listPublished({ category: "Editorial", limit: 1 });
    const second = await portfolio.listPublished({ category: "Editorial", limit: 1, cursor: first.nextCursor });
    const third = await portfolio.listPublished({ category: "Editorial", limit: 1, cursor: second.nextCursor });
    expect([first, second, third].map(({ items }) => items.map(({ id }) => id)))
      .toEqual([["portfolio-a"], ["portfolio-b"], ["portfolio-c"]]);
    expect([first.nextCursor, second.nextCursor, third.nextCursor]).toEqual(["portfolio-a", "portfolio-b", null]);
  });

  it("faz um upsert por lote e preserva direitos de fotos em conflitos", async () => {
    const galleries = new DrizzleGalleryRepository(db);
    await galleries.save(aGallery());
    await galleries.savePhotos([aPhoto({ paid: true, selected: true, orderId: "order-paid" })]);

    const query = vi.spyOn(client, "query");
    try {
      await galleries.savePhotos([]);
      expect(query).not.toHaveBeenCalled();
      await galleries.savePhotos([
        aPhoto({ fileName: "updated.jpg", previewKey: "previews/updated.jpg" }),
        aPhoto({ id: "photo-new", includedInPackage: true, selected: true }),
        aPhoto({ id: "photo-new", fileName: "latest.jpg" }),
      ]);
      expect(query).toHaveBeenCalledTimes(1);
    } finally {
      query.mockRestore();
    }
    expect(await galleries.findPhotoById("photo-1")).toMatchObject({
      fileName: "updated.jpg", previewKey: "previews/updated.jpg", paid: true, selected: true, orderId: "order-paid",
    });
    expect(await galleries.findPhotoById("photo-new")).toMatchObject({
      fileName: "latest.jpg", includedInPackage: true, selected: true,
    });
  });

  it("agrega vendas, estornos e valores a receber sem duplicar pedidos com vários itens", async () => {
    const orders = new DrizzleOrderRepository(db);
    const transactions = new DrizzleTransactionRepository(db);
    const useCase = new GetFinancialDashboardUseCase({ orders, transactions, logger: new FakeLogger() });
    const from = new Date(FIXED_NOW.getTime() - 1_000);
    const to = FIXED_NOW;
    const outside = new Date(from.getTime() - 1);
    const item = (id: string, cents: number, quantity: number) => OrderItem.create({
      id, description: id, unitPrice: Money.fromCents(cents), quantity,
    });

    const refundedOrder = aPaidOrder({
      id: "paid-package", type: OrderType.PACKAGE, createdAt: from,
      items: [item("package-a", 1_000, 2), item("package-b", 1_500, 2)],
    });
    refundedOrder.refund();
    await orders.save(refundedOrder);
    await orders.save(aPaidOrder({
      id: "paid-album", type: OrderType.ALBUM, createdAt: to, items: [item("album", 2_001, 1)],
    }));
    const awaiting = anOrder({
      id: "awaiting", type: OrderType.PACKAGE, createdAt: to, items: [item("awaiting-item", 1_000, 3)],
    });
    awaiting.requestPayment(PaymentMethod.PIX);
    await orders.save(awaiting);
    await orders.save(anOrder({ id: "pending", createdAt: from, items: [item("pending-item", 22, 1)] }));
    await orders.save(aPaidOrder({
      id: "outside", createdAt: outside, items: [item("outside-item", 9_999, 1)],
    }));

    const refund = aTransaction({
      id: "refund-inside", orderId: "paid-package", createdAt: to, amount: Money.fromCents(1_001),
    });
    refund.markPaid(to);
    refund.refund();
    await transactions.save(refund);
    const outsideRefund = aTransaction({
      id: "refund-outside", orderId: "outside", externalId: "pay-outside",
      createdAt: outside, amount: Money.fromCents(88),
    });
    outsideRefund.markPaid(to);
    outsideRefund.refund();
    await transactions.save(outsideRefund);

    const result = await useCase.execute({ format: "json", from: from.toISOString(), to: to.toISOString() });
    expect(result).toMatchObject({
      format: "json",
      dashboard: {
        grossRevenueCents: 7_001,
        refundedCents: 1_001,
        netRevenueCents: 6_000,
        availableBalanceCents: 6_000,
        receivableCents: 3_022,
        averageTicketCents: 3_501,
        paidOrders: 2,
        revenueByOrigin: [
          { origin: OrderType.PACKAGE, orders: 1, grossCents: 5_000 },
          { origin: OrderType.ALBUM, orders: 1, grossCents: 2_001 },
        ],
      },
    });
    expect(await orders.summarizeForDashboard({ to: new Date(0) })).toEqual({
      grossCents: 0, receivableCents: 0, paidOrders: 0, revenueByOrigin: [],
    });
    expect(await transactions.sumRefundedCents({ to: new Date(0) })).toBe(0);
  });

  it("reivindica evento com INSERT ON CONFLICT DO NOTHING RETURNING e deduplica pelo gatewayEventId", async () => {
    const events = new DrizzleWebhookEventRepository(db);
    const event = {
      id: "webhook-original",
      gatewayEventId: "gateway-event-13",
      provider: "asaas",
      eventType: "PAYMENT_CONFIRMED",
      receivedAt: FIXED_NOW,
      processedAt: FIXED_NOW,
    } as const;
    expect(await events.findByGatewayEventId(event.gatewayEventId)).toBeNull();

    const query = vi.spyOn(client, "query");
    try {
      expect(await events.claim(event)).toEqual(event);
      expect(query).toHaveBeenCalledWith(
        expect.objectContaining({
          text: expect.stringMatching(
            /insert into "webhook_events"[\s\S]*on conflict[\s\S]*do nothing[\s\S]*returning/i,
          ),
        }),
        expect.any(Array),
      );
    } finally {
      query.mockRestore();
    }

    expect(await events.claim({ ...event, id: "webhook-redelivery" })).toBeNull();
    expect(await events.findByGatewayEventId(event.gatewayEventId)).toEqual(event);

    const persisted = await db.select().from(schema.webhookEvents);
    expect(persisted).toEqual([event]);
  });

  it("migra os vínculos públicos legados para o pedido e mantém as reservas privadas", async () => {
    const galleries = new DrizzleGalleryRepository(db);
    const orders = new DrizzleOrderRepository(db);
    const galleryId = "gallery-migration-public";
    const photoId = "photo-migration-public";
    const privateGalleryId = "gallery-migration-private";
    const privatePhotoId = "photo-migration-private";
    const makeOrder = (id: string, photoIds: readonly string[]) => aPaidOrder({
      id, type: OrderType.ALBUM, galleryId, photoIds,
      items: [OrderItem.create({ id: `item-${id}`, description: id, unitPrice: Money.fromCents(100), quantity: 1 })],
    });

    await galleries.save(aGallery({ id: galleryId, type: GalleryType.PUBLIC_EVENT }));
    await galleries.save(aGallery({ id: privateGalleryId }));
    await orders.save(makeOrder("legacy-public-a", []));
    await orders.save(makeOrder("legacy-public-b", [photoId]));
    const tokenA = "a".repeat(64);
    const tokenB = "b".repeat(64);
    await orders.setDownloadToken("legacy-public-a", tokenA);
    await orders.setDownloadToken("legacy-public-b", tokenB);
    await galleries.savePhotos([
      aPhoto({ id: photoId, galleryId, paid: true, selected: true, orderId: "legacy-public-a" }),
      aPhoto({ id: privatePhotoId, galleryId: privateGalleryId, paid: true, selected: true, orderId: "legacy-private" }),
    ]);

    const sql = await readFile(new URL("../../drizzle/0003_public_photo_rights_by_order.sql", import.meta.url), "utf8");
    const migration = sql.replace(/^(?:BEGIN|COMMIT);[ \t]*\r?$/gm, "");
    await client.query(migration);
    await client.query(migration);

    expect(await orders.findByDownloadTokenForUpdate(tokenA))
      .toMatchObject({ id: "legacy-public-a", photoIds: [photoId], status: "PAID" });
    expect(await orders.findByDownloadTokenForUpdate(tokenB))
      .toMatchObject({ id: "legacy-public-b", photoIds: [photoId], status: "PAID" });
    expect(await galleries.findPhotoById(photoId)).toMatchObject({ orderId: null, paid: false, selected: false });
    expect(await galleries.findPhotoById(privatePhotoId))
      .toMatchObject({ orderId: "legacy-private", paid: true, selected: true });
  });

  it("persiste a auditoria do pedido e a preserva após estorno", async () => {
    const orders = new DrizzleOrderRepository(db);
    const order = aPaidOrder({
      id: "order-audited",
      items: [OrderItem.create({
        id: "item-audited", description: "Sinal", unitPrice: Money.fromCents(100), quantity: 1,
      })],
    });
    const audit = {
      manualOverride: true,
      reason: "recibo 123",
      updatedBy: "studio",
      updatedAt: FIXED_NOW.toISOString(),
      transactionId: "tx-audited",
      status: OrderStatus.PAID,
    } as const;
    await orders.save(order);
    expect((await orders.findById(order.id))?.statusOverride).toBeNull();
    order.recordStatusOverride(audit);
    await orders.save(order);

    const persisted = await orders.findById(order.id);
    expect(persisted?.statusOverride).toEqual(audit);
    if (!persisted) throw new Error("Pedido não persistido");
    persisted.refund();
    await orders.save(persisted);
    expect(await orders.findById(order.id)).toMatchObject({ status: OrderStatus.REFUNDED, statusOverride: audit });
  });
});
