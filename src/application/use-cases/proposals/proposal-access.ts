import type { Proposal } from "@/domain/entities/proposal";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { AccessDeniedError } from "@/domain/errors/domain-error";
import { NotFoundError, RateLimitExceededError } from "@/application/errors/application-error";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";

export const PROPOSAL_DEPOSIT_RESERVATION = "proposal-deposit:pending";

const PIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PIN_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

export interface ProposalAccessDeps {
  hasher: HasherPort;
  rateLimiter: RateLimiterPort;
}

export function generateProposalPin(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => PIN_ALPHABET[byte % PIN_ALPHABET.length]).join("");
}

/** ADR-0009: mediação completa, com o mesmo limite por proposta em todas as rotas. */
export async function authorizeProposalClient(
  proposal: Proposal | null,
  suppliedPin: string | undefined,
  { hasher, rateLimiter }: ProposalAccessDeps,
): Promise<Proposal> {
  if (!proposal || proposal.status === ProposalStatus.DRAFT || proposal.status === ProposalStatus.CANCELLED) {
    throw new NotFoundError("Proposta");
  }

  const pin = suppliedPin?.trim().toUpperCase();
  if (!pin || !PIN_PATTERN.test(pin) || !proposal.pinHash) {
    throw new AccessDeniedError("Informe um PIN válido para acessar a proposta.");
  }

  const key = `proposal-pin:${proposal.id}`;
  const result = await rateLimiter.consume({ key, limit: 5, windowSeconds: 900 });
  if (!result.allowed) throw new RateLimitExceededError(result.retryAfterSeconds);
  if (!(await hasher.verify(pin, proposal.pinHash))) {
    throw new AccessDeniedError("PIN da proposta inválido.");
  }
  await rateLimiter.reset(key);
  return proposal;
}
