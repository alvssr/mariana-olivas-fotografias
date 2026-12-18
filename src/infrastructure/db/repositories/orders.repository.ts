import { createHash } from "node:crypto";
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Order } from "@/domain/entities/order";
import type { Transaction } from "@/domain/entities/transaction";
import { Email } from "@/domain/value-objects/email";
import type {
  OrderListFilter,
  OrderRepository,
} from "@/application/ports/order.repository";
import type {
  TransactionListFilter,
  TransactionRepository,
} from "@/application/ports/transaction.repository";
import type {
  WebhookEvent,
  WebhookEventRepository,
} from "@/application/ports/webhook-event.repository";
import type { Database } from "../database";
import {
  orderFromRow,
  orderItemToRow,
  orderToRow,
  transactionFromRow,
  transactionToRow,
  webhookEventFromRow,
  webhookEventToRow,
} from "../mappers";
import {
  orderItems,
  orders,
  transactions,
  webhookEvents,
} from "../schema";

function dateRange(
  column: typeof orders.createdAt | typeof transactions.createdAt,
  filter?: { from?: Date; to?: Date },
) {
  const conditions = [];
  if (filter?.from) {
    conditions.push(gte(column, filter.from));
  }
  if (filter?.to) {
    conditions.push(lte(column, filter.to));
  }
  return conditions;
}

export class DrizzleOrderRepository implements OrderRepository {
  constructor(private readonly db: Database) {}

  async findByDownloadToken(token: string): Promise<Order | null> {
    const [row] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.downloadTokenHash, createHash("sha256").update(token).digest("hex")))
      .limit(1);
    return row ? this.findById(row.id) : null;
  }

  async setDownloadToken(orderId: string, token: string): Promise<void> {
    await this.db.update(orders)
      .set({ downloadTokenHash: createHash("sha256").update(token).digest("hex") })
      .where(eq(orders.id, orderId));
  }

  findById(id: string): Promise<Order | null> {
    return this.readOrder(id, false);
  }

  findByIdForUpdate(id: string): Promise<Order | null> {
    return this.readOrder(id, true);
  }

  private async readOrder(id: string, lock: boolean): Promise<Order | null> {
    const query = this.db
      .select()
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);
    const [row] = await (lock ? query.for("update") : query);
    if (!row) {
      return null;
    }
    const items = await this.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, id))
      .orderBy(asc(orderItems.position));
    return orderFromRow(row, items);
  }

  async findByClientEmail(email: string): Promise<Order[]> {
    const normalized = Email.create(email).value;
    const rows = await this.db
      .select()
      .from(orders)
      .where(eq(orders.clientEmail, normalized))
      .orderBy(asc(orders.createdAt));
    return this.attachItems(rows);
  }

  async list(filter?: OrderListFilter): Promise<Order[]> {
    const conditions = dateRange(orders.createdAt, filter);
    const rows = conditions.length
      ? await this.db
          .select()
          .from(orders)
          .where(and(...conditions))
          .orderBy(asc(orders.createdAt))
      : await this.db
          .select()
          .from(orders)
          .orderBy(asc(orders.createdAt));
    return this.attachItems(rows);
  }

  async save(order: Order): Promise<void> {
    const row = orderToRow(order);
    await this.db
      .insert(orders)
      .values(row)
      .onConflictDoUpdate({
        target: orders.id,
        set: {
          type: row.type,
          status: row.status,
          clientEmail: row.clientEmail,
          galleryId: row.galleryId,
          photoIds: row.photoIds,
          paymentMethod: row.paymentMethod,
          createdAt: row.createdAt,
          paidAt: row.paidAt,
          cancelledAt: row.cancelledAt,
        },
      });

    await this.db.delete(orderItems).where(eq(orderItems.orderId, order.id));
    if (order.items.length > 0) {
      await this.db
        .insert(orderItems)
        .values(
          order.items.map((item, index) =>
            orderItemToRow(order.id, item, index),
          ),
        );
    }
  }

  private async attachItems(
    rows: (typeof orders.$inferSelect)[],
  ): Promise<Order[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((row) => row.id);
    const itemRows = await this.db
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, ids))
      .orderBy(asc(orderItems.position));

    const byOrder = new Map<string, typeof itemRows>();
    for (const item of itemRows) {
      const list = byOrder.get(item.orderId) ?? [];
      list.push(item);
      byOrder.set(item.orderId, list);
    }

    return rows.map((row) => orderFromRow(row, byOrder.get(row.id) ?? []));
  }
}

export class DrizzleTransactionRepository implements TransactionRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<Transaction | null> {
    const [row] = await this.db
      .select()
      .from(transactions)
      .where(eq(transactions.id, id))
      .limit(1);
    return row ? transactionFromRow(row) : null;
  }

  async findByExternalId(externalId: string): Promise<Transaction | null> {
    const [row] = await this.db
      .select()
      .from(transactions)
      .where(eq(transactions.externalId, externalId))
      .limit(1);
    return row ? transactionFromRow(row) : null;
  }

  async findByOrderId(orderId: string): Promise<Transaction[]> {
    const rows = await this.db
      .select()
      .from(transactions)
      .where(eq(transactions.orderId, orderId))
      .orderBy(asc(transactions.createdAt));
    return rows.map(transactionFromRow);
  }

  async list(filter?: TransactionListFilter): Promise<Transaction[]> {
    const conditions = dateRange(transactions.createdAt, filter);
    const rows = conditions.length
      ? await this.db
          .select()
          .from(transactions)
          .where(and(...conditions))
          .orderBy(asc(transactions.createdAt))
      : await this.db
          .select()
          .from(transactions)
          .orderBy(asc(transactions.createdAt));
    return rows.map(transactionFromRow);
  }

  async save(transaction: Transaction): Promise<void> {
    const row = transactionToRow(transaction);
    await this.db
      .insert(transactions)
      .values(row)
      .onConflictDoUpdate({
        target: transactions.id,
        set: {
          orderId: row.orderId,
          amountCents: row.amountCents,
          method: row.method,
          status: row.status,
          externalId: row.externalId,
          createdAt: row.createdAt,
          processedAt: row.processedAt,
        },
      });
  }
}

export class DrizzleWebhookEventRepository implements WebhookEventRepository {
  constructor(private readonly db: Database) {}

  async findByGatewayEventId(
    gatewayEventId: string,
  ): Promise<WebhookEvent | null> {
    // Serializa reentregas do mesmo evento até o commit da Unit of Work (ADR-0007).
    await this.db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${gatewayEventId}, 0))`);
    const [row] = await this.db
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.gatewayEventId, gatewayEventId))
      .limit(1);
    return row ? webhookEventFromRow(row) : null;
  }

  async save(event: WebhookEvent): Promise<void> {
    const row = webhookEventToRow(event);
    await this.db
      .insert(webhookEvents)
      .values(row)
      .onConflictDoUpdate({
        target: webhookEvents.gatewayEventId,
        set: {
          eventType: row.eventType,
          receivedAt: row.receivedAt,
          processedAt: row.processedAt,
        },
      });
  }
}
