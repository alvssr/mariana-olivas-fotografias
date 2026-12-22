import type { Order } from "@/domain/entities/order";
import type { OrderType } from "@/domain/enums/order-type";

export interface OrderListFilter {
  from?: Date;
  to?: Date;
}

export interface MonthlyPeriod {
  from: Date;
  /** Limite superior exclusivo (`<`): início do período seguinte. */
  to: Date;
}

export interface OrderDashboardTotals {
  grossCents: number;
  receivableCents: number;
  paidOrders: number;
  revenueByOrigin: Array<{ origin: OrderType; orders: number; grossCents: number }>;
}

export interface MonthlyRevenueTotals {
  month: string;
  cents: number;
}

export interface OrderRepository {
  findById(id: string): Promise<Order | null>;
  findByIdForUpdate(id: string): Promise<Order | null>;
  findByDownloadToken(token: string): Promise<Order | null>;
  findByDownloadTokenForUpdate(token: string): Promise<Order | null>;
  setDownloadToken(orderId: string, token: string): Promise<void>;
  /** Bloqueia os pedidos durante a anonimização para preservar conciliações concorrentes. */
  findByClientEmail(email: string): Promise<Order[]>;
  list(filter?: OrderListFilter): Promise<Order[]>;
  summarizeForDashboard(filter?: OrderListFilter): Promise<OrderDashboardTotals>;
  summarizeMonthlyPaidRevenue(
    filter: MonthlyPeriod,
  ): Promise<MonthlyRevenueTotals[]>;
  save(order: Order): Promise<void>;
}
