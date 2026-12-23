import { createHash } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import type { Order } from "@/domain/entities/order";
import type { Transaction } from "@/domain/entities/transaction";
import { OrderStatus } from "@/domain/enums/order-status";
import type { OrderType } from "@/domain/enums/order-type";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Email } from "@/domain/value-objects/email";
import type {
  MonthlyRevenueTotals,
  OrderDashboardTotals,
  OrderListFilter,
  OrderRepository,
} from "@/application/ports/order.repository";
import type {
  GatewayRevenueTotals,
  MonthlyRefundTotals,
  StatementRow,
  TransactionListFilter,
  TransactionRepository,
  TransactionStatementFilter,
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

function hashDownloadToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class DrizzleOrderRepository implements OrderRepository {
  constructor(private readonly db: Database) {}

  findByDownloadToken(token: string): Promise<Order | null> {
    return this.readOrder(eq(orders.downloadTokenHash, hashDownloadToken(token)), false);
  }

  findByDownloadTokenForUpdate(token: string): Promise<Order | null> {
    return this.readOrder(eq(orders.downloadTokenHash, hashDownloadToken(token)), true);
  }

  async setDownloadToken(orderId: string, token: string): Promise<void> {
    await this.db.update(orders)
      .set({ downloadTokenHash: hashDownloadToken(token) })
      .where(eq(orders.id, orderId));
  }

  findById(id: string): Promise<Order | null> {
    return this.readOrder(eq(orders.id, id), false);
  }

  findByIdForUpdate(id: string): Promise<Order | null> {
    return this.readOrder(eq(orders.id, id), true);
  }

  private async readOrder(condition: SQL, lock: boolean): Promise<Order | null> {
    const query = this.db
      .select()
      .from(orders)
      .where(condition)
      .limit(1);
    const [row] = await (lock ? query.for("update") : query);
    if (!row) {
      return null;
    }
    const items = await this.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, row.id))
      .orderBy(asc(orderItems.position));
    return orderFromRow(row, items);
  }

  async findByClientEmail(email: string): Promise<Order[]> {
    const normalized = Email.reconstitute(email).value;
    const rows = await this.db
      .select()
      .from(orders)
      .where(eq(orders.clientEmail, normalized))
      .orderBy(asc(orders.createdAt), asc(orders.id))
      .for("update");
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

  async summarizeForDashboard(filter?: OrderListFilter): Promise<OrderDashboardTotals> {
    // Uma linha por pedido antes da contagem evita contar cada item como uma venda.
    const perOrder = this.db
      .select({
        origin: orders.type,
        status: orders.status,
        paidAt: orders.paidAt,
        createdAt: orders.createdAt,
        cents: sql`coalesce(sum(${orderItems.unitPriceCents}::numeric * ${orderItems.quantity}), 0)`.as("cents"),
      })
      .from(orders)
      .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(and(...dateRange(orders.createdAt, filter)))
      .groupBy(orders.id)
      .as("per_order");

    const paid = sql`${perOrder.paidAt} is not null`;
    const receivable = inArray(perOrder.status, [OrderStatus.PENDING, OrderStatus.AWAITING_PAYMENT]);
    const rows = await this.db
      .select({
        origin: perOrder.origin,
        paidOrders: sql`count(*) filter (where ${paid})`.mapWith(Number),
        grossCents: sql`coalesce(sum(${perOrder.cents}) filter (where ${paid}), 0)`.mapWith(Number),
        receivableCents: sql`coalesce(sum(${perOrder.cents}) filter (where ${receivable}), 0)`.mapWith(Number),
      })
      .from(perOrder)
      .groupBy(perOrder.origin)
      .orderBy(sql`min(${perOrder.createdAt}) filter (where ${paid})`, asc(perOrder.origin));

    const totals: OrderDashboardTotals = { grossCents: 0, receivableCents: 0, paidOrders: 0, revenueByOrigin: [] };
    for (const row of rows) {
      totals.grossCents += row.grossCents;
      totals.receivableCents += row.receivableCents;
      totals.paidOrders += row.paidOrders;
      if (row.paidOrders > 0) {
        totals.revenueByOrigin.push({
          origin: row.origin as OrderType,
          orders: row.paidOrders,
          grossCents: row.grossCents,
        });
      }
    }
    return totals;
  }

  async summarizeMonthlyPaidRevenue(range: {
    from: Date;
    to: Date;
  }): Promise<MonthlyRevenueTotals[]> {
    const perOrder = this.db
      .select({
        id: orders.id,
        paidAt: orders.paidAt,
        cents: sql`coalesce(sum(${orderItems.unitPriceCents}::numeric * ${orderItems.quantity}), 0)`.as("cents"),
      })
      .from(orders)
      .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(
        and(
          isNotNull(orders.paidAt),
          gte(orders.paidAt, range.from),
          lt(orders.paidAt, range.to),
        ),
      )
      .groupBy(orders.id)
      .as("paid_orders_per_month");

    const month = sql<string>`to_char(${perOrder.paidAt} at time zone 'UTC', 'YYYY-MM')`;
    return this.db
      .select({
        month,
        cents: sql`coalesce(sum(${perOrder.cents}), 0)`.mapWith(Number),
      })
      .from(perOrder)
      .groupBy(month);
  }

  async save(order: Order): Promise<void> {
    const row = orderToRow(order);
    const items = order.items.map((item, index) => orderItemToRow(order.id, item, index));
    await this.db.transaction(async (tx) => {
      await tx
        .insert(orders)
        .values(row)
        .onConflictDoUpdate({
          target: orders.id,
          set: {
            type: row.type,
            status: row.status,
            clientEmail: row.clientEmail,
            clientPhone: row.clientPhone,
            galleryId: row.galleryId,
            photoIds: row.photoIds,
            paymentMethod: row.paymentMethod,
            createdAt: row.createdAt,
            paidAt: row.paidAt,
            cancelledAt: row.cancelledAt,
            disputedAt: row.disputedAt,
            refundedAt: sql`coalesce(${orders.refundedAt}, excluded.refunded_at)`,
            statusOverride: sql`coalesce(${orders.statusOverride}, excluded.status_override)`,
          },
        });

      const forOrder = eq(orderItems.orderId, order.id);
      const existing = await tx.select().from(orderItems).where(forOrder)
        .orderBy(asc(orderItems.position));
      const unchanged = existing.length === items.length && existing.every((saved, index) => {
        const item = items[index]!;
        return saved.id === item.id && saved.position === item.position &&
          saved.description === item.description && saved.unitPriceCents === item.unitPriceCents &&
          saved.quantity === item.quantity;
      });
      if (unchanged) return;

      // shortcut: replace the item list when it changes; diff individual rows if edits become frequent.
      if (existing.length) await tx.delete(orderItems).where(forOrder);
      if (items.length) await tx.insert(orderItems).values(items);
    });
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

  async listStatement(
    filter?: TransactionStatementFilter,
  ): Promise<StatementRow[]> {
    const conditions = dateRange(transactions.createdAt, filter);
    if (filter?.status) {
      conditions.push(eq(transactions.status, filter.status));
    }
    if (filter?.method) {
      conditions.push(eq(transactions.method, filter.method));
    }
    if (filter?.origin) {
      conditions.push(eq(orders.type, filter.origin));
    }

    let query = this.db
      .select({ transaction: transactions, origin: orders.type, orderStatus: orders.status, disputedAt: orders.disputedAt })
      .from(transactions)
      .leftJoin(orders, eq(orders.id, transactions.orderId))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(transactions.createdAt), asc(transactions.id))
      .$dynamic();

    if (filter?.limit !== undefined) {
      query = query.limit(filter.limit);
    }
    if (filter?.offset !== undefined) {
      query = query.offset(filter.offset);
    }

    const rows = await query;
    return rows.map((row) => ({
      transaction: transactionFromRow(row.transaction),
      origin: (row.origin as OrderType | null) ?? null,
      orderStatus: row.orderStatus as OrderStatus | null,
      disputedAt: row.disputedAt,
    }));
  }

  async sumRefundedCents(filter?: TransactionListFilter): Promise<number> {
    const [row] = await this.db
      .select({ cents: sql`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(Number) })
      .from(transactions)
      .where(and(eq(transactions.status, TransactionStatus.REFUNDED), ...dateRange(transactions.createdAt, filter)));
    return row?.cents ?? 0;
  }

  async summarizeGatewayRevenue(filter?: TransactionListFilter): Promise<GatewayRevenueTotals> {
    const [row] = await this.db.select({
      grossCents: sql`coalesce(sum(${transactions.amountCents}) filter (where ${transactions.gatewayNetCents} is not null), 0)`.mapWith(Number),
      netCents: sql`coalesce(sum(${transactions.gatewayNetCents}), 0)`.mapWith(Number),
      reportedPayments: sql`count(${transactions.gatewayNetCents})`.mapWith(Number),
      missingPayments: sql`count(*) - count(${transactions.gatewayNetCents})`.mapWith(Number),
    })
      .from(transactions)
      .innerJoin(orders, eq(orders.id, transactions.orderId))
      .where(and(eq(transactions.status, TransactionStatus.PAID), isNull(orders.disputedAt),
        inArray(orders.status, [OrderStatus.PAID, OrderStatus.DELIVERED]), ...dateRange(transactions.createdAt, filter)));
    return row!;
  }

  async summarizeMonthlyRefundedCents(range: {
    from: Date;
    to: Date;
  }): Promise<MonthlyRefundTotals[]> {
    const month = sql<string>`to_char(${transactions.createdAt} at time zone 'UTC', 'YYYY-MM')`;
    return this.db
      .select({
        month,
        cents: sql`coalesce(sum(${transactions.amountCents}), 0)`.mapWith(Number),
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.status, TransactionStatus.REFUNDED),
          gte(transactions.createdAt, range.from),
          lt(transactions.createdAt, range.to),
        ),
      )
      .groupBy(month);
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
          gatewayNetCents: row.gatewayNetCents,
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
    const [row] = await this.db
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.gatewayEventId, gatewayEventId))
      .limit(1);
    return row ? webhookEventFromRow(row) : null;
  }

  async claim(event: WebhookEvent): Promise<WebhookEvent | null> {
    const row = webhookEventToRow(event);
    const [inserted] = await this.db
      .insert(webhookEvents)
      .values(row)
      .onConflictDoNothing({ target: webhookEvents.gatewayEventId })
      .returning();
    if (inserted) {
      return webhookEventFromRow(inserted);
    }
    // Evento legado pendente pode ser reivindicado uma única vez.
    const [reclaimed] = await this.db
      .update(webhookEvents)
      .set({ eventType: row.eventType, processedAt: row.processedAt })
      .where(
        and(
          eq(webhookEvents.gatewayEventId, row.gatewayEventId),
          isNull(webhookEvents.processedAt),
        ),
      )
      .returning();
    return reclaimed ? webhookEventFromRow(reclaimed) : null;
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
