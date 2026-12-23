import type { Proposal } from "@/domain/entities/proposal";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { AccessDeniedError } from "@/domain/errors/domain-error";
import { NotFoundError, RateLimitExceededError } from "@/application/errors/application-error";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";
export { generateAccessPin as generateProposalPin } from "@/application/shared/access-pin";

export const PROPOSAL_DEPOSIT_RESERVATION = "proposal-deposit:pending";

const PIN_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

const PIN_RATE_LIMIT = 5;
const PIN_GLOBAL_RATE_LIMIT = 50;
const PIN_RATE_WINDOW_SECONDS = 900;
const FALLBACK_CLIENT_KEY = "http";

export interface ProposalAccessDeps {
  hasher: HasherPort;
  rateLimiter: RateLimiterPort;
  clientKey?: string;
}

/** ADR-0009: mediação completa, com o mesmo limite por proposta em todas as rotas. */
export async function authorizeProposalClient(
  proposal: Proposal | null,
  suppliedPin: string | undefined,
  { hasher, rateLimiter, clientKey = FALLBACK_CLIENT_KEY }: ProposalAccessDeps,
): Promise<Proposal> {
  if (!proposal || proposal.status === ProposalStatus.DRAFT || proposal.status === ProposalStatus.CANCELLED) {
    throw new NotFoundError("Proposta");
  }

  const pin = suppliedPin?.trim().toUpperCase();
  if (!pin || !PIN_PATTERN.test(pin) || !proposal.pinHash) {
    throw new AccessDeniedError("Informe um PIN válido para acessar a proposta.");
  }

  const clientRateKey = `proposal-pin:${proposal.id}:${clientKey}`;
  const grant = await rateLimiter.verifiedPinGrant(clientRateKey, pin, proposal.pinHash);
  if (grant.valid) return proposal;

  const globalRateKey = `proposal-pin:${proposal.id}:global`;
  const [clientLimit, globalLimit] = await Promise.all([
    rateLimiter.consume({ key: clientRateKey, limit: PIN_RATE_LIMIT, windowSeconds: PIN_RATE_WINDOW_SECONDS }),
    clientKey === FALLBACK_CLIENT_KEY
      ? Promise.resolve(null)
      : rateLimiter.consume({ key: globalRateKey, limit: PIN_GLOBAL_RATE_LIMIT, windowSeconds: PIN_RATE_WINDOW_SECONDS }),
  ]);
  if (!clientLimit.allowed || (globalLimit !== null && !globalLimit.allowed)) {
    throw new RateLimitExceededError(
      Math.max(
        clientLimit.allowed ? 0 : clientLimit.retryAfterSeconds,
        globalLimit && !globalLimit.allowed ? globalLimit.retryAfterSeconds : 0,
      ),
    );
  }
  if (!(await hasher.verify(pin, proposal.pinHash))) {
    throw new AccessDeniedError("PIN da proposta inválido.");
  }
  await rateLimiter.reset(clientRateKey);
  await grant.grant();
  return proposal;
}
