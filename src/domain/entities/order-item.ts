import type { Money } from "../value-objects/money";
import { requireIntegerAtLeast, requireNonEmptyString } from "./validation";

export interface OrderItemProps {
  id: string;
  description: string;
  unitPrice: Money;
  quantity: number;
}

/**
 * Linha de pedido. `subtotal` é sempre calculado por multiplicação inteira
 * em centavos (sem IEEE 754 — ADR-0005).
 */
export class OrderItem {
  private readonly idValue: string;
  private readonly descriptionValue: string;
  private readonly unitPriceValue: Money;
  private readonly quantityValue: number;

  private constructor(props: OrderItemProps) {
    this.idValue = requireNonEmptyString(props.id, "ID do item de pedido");
    this.descriptionValue = requireNonEmptyString(props.description, "Descrição do item");
    this.unitPriceValue = props.unitPrice;
    this.quantityValue = requireIntegerAtLeast(props.quantity, 1, "Quantidade");
  }

  static create(props: OrderItemProps): OrderItem {
    return new OrderItem(props);
  }

  get id(): string {
    return this.idValue;
  }

  get description(): string {
    return this.descriptionValue;
  }

  get unitPrice(): Money {
    return this.unitPriceValue;
  }

  get quantity(): number {
    return this.quantityValue;
  }

  get subtotal(): Money {
    return this.unitPriceValue.multiply(this.quantityValue);
  }
}
