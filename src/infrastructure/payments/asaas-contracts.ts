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
  deleted?: boolean;
}

export interface AsaasPaymentPage {
  data?: AsaasPayment[];
  hasMore?: boolean;
}

export type AsaasHttpMethod = "GET" | "POST" | "DELETE";

export interface AsaasRequestOptions {
  method?: AsaasHttpMethod;
  body?: unknown;
  idempotencyKey?: string;
}
