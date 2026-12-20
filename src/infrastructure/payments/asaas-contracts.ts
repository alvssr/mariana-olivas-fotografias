export interface AsaasCustomer {
  id: string;
}

export interface AsaasCustomerList {
  data?: AsaasCustomer[];
}

export interface AsaasPayment {
  id: string;
  value?: number;
  externalReference?: string | null;
  status?: string;
  invoiceUrl?: string;
}

export interface AsaasPaymentPage {
  data?: AsaasPayment[];
  hasMore?: boolean;
}

export type AsaasHttpMethod = "GET" | "POST";

export interface AsaasRequestOptions {
  method?: AsaasHttpMethod;
  body?: unknown;
  idempotencyKey?: string;
}
