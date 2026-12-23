export interface AsaasCustomer {
  id: string;
  deleted?: boolean;
  email?: string | null;
  cpfCnpj?: string | null;
  phone?: string | null;
  mobilePhone?: string | null;
}

export interface AsaasCustomerList {
  data?: AsaasCustomer[];
}

export interface AsaasPayment {
  id: string;
  customer?: string;
  value?: number;
  netValue?: number;
  externalReference?: string | null;
  status?: string;
  bankSlipUrl?: string | null;
  dueDate?: string;
  installment?: string | null;
  billingType?: string;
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
  timeoutMs?: number;
}
