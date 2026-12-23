import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { faClock } from "@fortawesome/free-regular-svg-icons";
import {
  faBookOpen,
  faBoxOpen,
  faCheck,
  faImage,
  faRotateLeft,
  faTriangleExclamation,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  [TransactionStatus.PAID]: "Liquidado",
  [TransactionStatus.PENDING]: "Pendente",
  [TransactionStatus.AUTHORIZED]: "A Liberar",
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

/** Badge colors and decorative icon shared by the dashboard and dialogs. */
export type FinanceBadgeStyle = {
  className: string;
  icon: IconDefinition;
};

const settled = {
  className: "border-finance-pine-border bg-finance-pine-soft text-finance-pine",
  icon: faCheck,
};
const pending = {
  className: "border-finance-pending bg-finance-pending-soft text-finance-pending",
  icon: faClock,
};
const refunded = {
  className: "border-finance-refunded bg-finance-refunded-soft text-finance-refunded",
  icon: faRotateLeft,
};
const critical = {
  className: "border-finance-critical bg-finance-critical-soft text-finance-critical",
  icon: faXmark,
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
} satisfies Record<OrderStatus | TransactionStatus, FinanceBadgeStyle>;

/** A disputa pode coexistir com qualquer status da cobrança. */
export const DISPUTE_STYLE: FinanceBadgeStyle = {
  ...critical,
  icon: faTriangleExclamation,
};

/** Acentos e pictogramas por origem, compartilhados entre extrato e resumo. */
export const ORIGIN_STYLES = {
  [OrderType.PACKAGE]: {
    className: "border-finance-pine-border bg-finance-pine-soft text-finance-pine",
    icon: faBoxOpen,
  },
  [OrderType.ALBUM]: {
    className: "border-finance-album bg-finance-album-soft text-finance-album",
    icon: faBookOpen,
  },
  [OrderType.EXTRA_PHOTOS]: {
    className: "border-finance-upsell bg-finance-upsell-soft text-finance-upsell",
    icon: faImage,
  },
} satisfies Record<OrderType, FinanceBadgeStyle>;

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
