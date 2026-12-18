import type { Order } from "@/domain/entities/order";

export interface OrderListFilter {
  from?: Date;
  to?: Date;
}

export interface OrderRepository {
  findById(id: string): Promise<Order | null>;
  findByIdForUpdate(id: string): Promise<Order | null>;
  findByDownloadToken(token: string): Promise<Order | null>;
  setDownloadToken(orderId: string, token: string): Promise<void>;
  findByClientEmail(email: string): Promise<Order[]>;
  list(filter?: OrderListFilter): Promise<Order[]>;
  save(order: Order): Promise<void>;
}
