/**
 * Chamadas HTTP do CRM Kanban e interpretação tipada das respostas.
 */

import { z } from "zod";
import {
  listQuoteRequestsOutputSchema,
  type ListQuoteRequestsOutput,
} from "@/application/dtos/admin";
import {
  listAdminProposalsOutputSchema,
  type ListAdminProposalsOutput,
} from "@/application/dtos/proposals";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";

const QUOTES_ENDPOINT = "/api/admin/quotes";
const PROPOSALS_ENDPOINT = "/api/admin/proposals";
const QUOTE_STATUS_ENDPOINT = "/api/admin/quotes/status";
const JSON_HEADERS = { "Content-Type": "application/json" } as const;

const quoteStatusUpdateSchema = z.object({
  id: z.string(),
  status: z.enum(QuoteRequestStatus),
});

export interface QuoteStatusUpdate {
  id: string;
  status: QuoteRequestStatus;
}

/** Carrega em paralelo as solicitações de orçamento e as propostas do CRM. */
export async function fetchCrmResponses(
  signal?: AbortSignal,
): Promise<[Response, Response]> {
  return Promise.all([
    fetch(QUOTES_ENDPOINT, { cache: "no-store", signal }),
    fetch(PROPOSALS_ENDPOINT, { cache: "no-store", signal }),
  ]);
}

/** Extrai e valida a lista de solicitações de orçamento. */
export async function parseQuotesResponse(
  response: Response,
): Promise<ListQuoteRequestsOutput> {
  return listQuoteRequestsOutputSchema.parse(await response.json());
}

/** Extrai e valida propostas e métricas do funil. */
export async function parseProposalsResponse(
  response: Response,
): Promise<ListAdminProposalsOutput> {
  return listAdminProposalsOutputSchema.parse(await response.json());
}

/** Atualiza o status do lead no Kanban (transição explícita). */
export async function requestQuoteStatusUpdate(
  quoteRequestId: string,
  status: QuoteRequestStatus,
  expectedStatus?: QuoteRequestStatus,
): Promise<Response> {
  return fetch(QUOTE_STATUS_ENDPOINT, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ quoteRequestId, status, expectedStatus }),
  });
}

export async function parseQuoteStatusUpdate(
  response: Response,
): Promise<QuoteStatusUpdate> {
  return quoteStatusUpdateSchema.parse(await response.json());
}
