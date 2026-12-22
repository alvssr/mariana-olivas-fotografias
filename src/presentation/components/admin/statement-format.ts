import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  [TransactionStatus.PAID]: "Liquidado",
  [TransactionStatus.PENDING]: "Pendente",
  [TransactionStatus.AUTHORIZED]: "Autorizado",
  [TransactionStatus.REFUNDED]: "Reembolsado",
  [TransactionStatus.FAILED]: "Falhou",
  [TransactionStatus.CANCELLED]: "Cancelado",
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: "Pendente",
  [OrderStatus.AWAITING_PAYMENT]: "Aguardando pagamento",
  [OrderStatus.PAID]: "Pago",
  [OrderStatus.DELIVERED]: "Entregue",
  [OrderStatus.FAILED]: "Falhou",
  [OrderStatus.CANCELLED]: "Cancelado",
  [OrderStatus.REFUNDED]: "Reembolsado",
};

const settled = {
  className: "border-primary bg-soft-highlight text-on-soft-highlight",
  icon: "m3 8 3 3 7-7",
};
const pending = {
  className: "border-finance-pending bg-finance-pending-soft text-finance-pending",
  icon: "M14 8a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM8 4.5V8l2 1",
};
const refunded = {
  className: "border-finance-refunded bg-finance-refunded-soft text-finance-refunded",
  icon: "M6 3 2 7l4 4M2 7h8a4 4 0 0 1 4 4v2",
};
const critical = {
  className: "border-finance-critical bg-finance-critical-soft text-finance-critical",
  icon: "m4 4 8 8m0-8-8 8",
};

/** Apresentação dos status da cobrança e do pedido, sem alterar seus significados. */
export const STATUS_STYLES = {
  PAID: settled,
  DELIVERED: settled,
  PENDING: pending,
  AWAITING_PAYMENT: pending,
  AUTHORIZED: pending,
  REFUNDED: refunded,
  FAILED: critical,
  CANCELLED: critical,
} satisfies Record<OrderStatus | TransactionStatus, typeof settled>;

/** A disputa pode coexistir com qualquer status da cobrança. */
export const DISPUTE_STYLE = {
  ...critical,
  icon: "m8 2 6.5 11H1.5L8 2ZM8 6v2.5m0 2v.25",
};

/** Acentos e pictogramas por origem, compartilhados entre extrato e resumo. */
export const ORIGIN_STYLES = {
  [OrderType.PACKAGE]: {
    className: "border-primary bg-soft-highlight text-on-soft-highlight",
    icon: "M2 5h12v8H2zM5 5V3h6v2m-9 3h12",
  },
  [OrderType.ALBUM]: {
    className: "border-finance-album bg-finance-album-soft text-finance-album",
    icon: "M4 2h9v12H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm-1 9h10",
  },
  [OrderType.EXTRA_PHOTOS]: {
    className: "border-finance-upsell bg-finance-upsell-soft text-finance-upsell",
    icon: "M2 3h12v10H2zM5 10l2-2 2 2m1-5v4m-2-2h4",
  },
} satisfies Record<OrderType, typeof settled>;

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  [PaymentMethod.PIX]: "Pix",
  [PaymentMethod.CREDIT_CARD]: "Cartão de crédito",
  [PaymentMethod.DEBIT_CARD]: "Cartão de débito",
  [PaymentMethod.BOLETO]: "Boleto",
};

export const statementCurrency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
