/**
 * Chamadas HTTP administrativas de propostas (criação, edição e envio).
 * Isola rotas e verbos do estado de UI; respostas são interpretadas na borda.
 */

import {
  adminProposalSchema,
  createProposalOutputSchema,
  sendProposalOutputSchema,
  type AdminProposal,
  type CreateProposalOutput,
  type SendProposalOutput,
} from "@/application/dtos/proposals";
import type { ProposalPayload } from "./proposal-prep";

const PROPOSALS_ENDPOINT = "/api/admin/proposals";
const PROPOSALS_SEND_ENDPOINT = "/api/admin/proposals/send";

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/** Cria uma proposta vinculada ao lead (`quoteRequestId`). */
export async function createProposalRequest(
  quoteRequestId: string,
  payload: ProposalPayload,
): Promise<Response> {
  return fetch(PROPOSALS_ENDPOINT, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ ...payload, quoteRequestId }),
  });
}

/** Atualiza uma proposta existente (rascunho ou edição). */
export async function updateProposalRequest(
  proposalId: string,
  payload: ProposalPayload,
): Promise<Response> {
  return fetch(`${PROPOSALS_ENDPOINT}/${encodeURIComponent(proposalId)}`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
}

/**
 * Solicita o envio real da proposta, opcionalmente emitindo um novo PIN.
 * A transição para `Proposta Enviada` depende do sucesso desta resposta.
 */
export async function sendProposalRequest(
  proposalId: string,
  issuePin: boolean,
): Promise<Response> {
  return fetch(PROPOSALS_SEND_ENDPOINT, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ proposalId, issuePin }),
  });
}

export async function parseCreatedProposal(
  response: Response,
): Promise<CreateProposalOutput> {
  return createProposalOutputSchema.parse(await response.json());
}

export async function parseUpdatedProposal(
  response: Response,
): Promise<AdminProposal> {
  return adminProposalSchema.parse(await response.json());
}

export async function parseSentProposal(
  response: Response,
): Promise<SendProposalOutput> {
  return sendProposalOutputSchema.parse(await response.json());
}
