import * as cases from "@/application/use-cases";
import {
  adminCredential,
  bodyWithPathId,
  command,
  lastPathSegment,
  proposalPin,
  route,
} from "./http-utils";
import { json, readJson } from "./responses";
import { cardCheckoutIp } from "./card-checkout-request";
import { AccessDeniedError } from "@/domain/errors/domain-error";

const PROPOSAL_ID_FIELD = "proposalId";

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return request.headers.get("x-real-ip")?.trim() || "http";
}

function withClientKey<T extends object>(deps: T, request: Request): T & { clientKey: string } {
  return { ...deps, clientKey: clientIp(request) };
}

/** Cria uma proposta comercial vinculada a um orçamento (admin, HTTP 201). */
export const proposal = command(cases.CreateProposalUseCase, true, 201);

/** Envia a proposta ao cliente, emitindo PIN quando necessário (admin). */
export const sendProposal = command(cases.SendProposalUseCase, true);

/** Aceite público da proposta com geração de cobrança de sinal. */
export const accept = route(async (deps, request) => {
  const pin = proposalPin(request);
  if (!pin) throw new AccessDeniedError("Informe um PIN válido para acessar a proposta.");
  const body = await readJson(request, 8 * 1024);
  return json(await new cases.AcceptProposalAndCreateDepositUseCase(withClientKey(deps, request)).execute(
    body, pin, await cardCheckoutIp(request, body, deps),
  ));
});

export const proposalDeposit = route(async (deps, request) =>
  json(await new cases.AcceptProposalAndCreateDepositUseCase(withClientKey(deps, request)).recover(await readJson(request), proposalPin(request))),
);

/** Registra contraproposta pública do cliente (ADR-0009/0014). */
export const counterProposal = route(async (deps, request) =>
  json(
    await new cases.CounterProposalUseCase(withClientKey(deps, request)).execute(
      await readJson(request),
      proposalPin(request),
    ),
  ),
);

/** Registra recusa pública da proposta e reflete a perda no CRM. */
export const declineProposal = route(async (deps, request) =>
  json(
    await new cases.DeclineProposalUseCase(withClientKey(deps, request)).execute(
      await readJson(request),
      proposalPin(request),
    ),
  ),
);

/** Lista propostas e métricas do CRM (admin). */
export const adminProposals = route(
  async (deps) => json(await new cases.ListAdminProposalsUseCase(deps).execute()),
  true,
);

/** Atualiza o plano comercial de uma proposta pelo id na URL (admin). */
export const updateProposal = route(async (deps, request) => {
  const proposalId = lastPathSegment(request);
  const body = await readJson(request);
  return json(
    await new cases.UpdateProposalUseCase(deps).execute(
      bodyWithPathId(body, PROPOSAL_ID_FIELD, proposalId),
    ),
  );
}, true);

/**
 * Expõe a proposta por id/código público. Credencial administrativa válida
 * dispensa PIN; clientes exigem PIN (mediação completa — ADR-0009/0014).
 */
export const proposalDetails = route(async (deps, request) => {
  const id = lastPathSegment(request);
  const credential = adminCredential(request);
  const admin =
    credential !== null && (await deps.adminAuth.isAuthorized(credential));
  return json(
    await new cases.GetProposalUseCase(withClientKey(deps, request)).execute(
      { id },
      { admin, pin: proposalPin(request) },
    ),
  );
});
