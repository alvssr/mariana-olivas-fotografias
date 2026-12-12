import type { Order } from "@/domain/entities/order";

export interface OrderListFilter {
  from?: Date;
  to?: Date;
}

export interface OrderRepository {
  findById(id: string): Promise<Order | null>;
  findByClientEmail(email: string): Promise<Order[]>;
  list(filter?: OrderListFilter): Promise<Order[]>;
  save(order: Order): Promise<void>;
}
