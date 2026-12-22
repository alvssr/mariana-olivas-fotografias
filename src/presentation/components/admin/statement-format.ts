import { OrderStatus } from "@/domain/enums/order-status";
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
