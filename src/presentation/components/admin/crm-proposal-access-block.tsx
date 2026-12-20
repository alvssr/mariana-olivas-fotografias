import type { AdminProposal } from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { formatCents } from "./proposal-format";

const COPY_ACTION_LABEL = "Copiar";
const COPIED_ACTION_LABEL = "Copiado";
const ACTION_BUTTON_CLASS =
  "shrink-0 rounded-xs border border-border bg-surface px-2 py-1 font-label text-label-sm text-primary transition-colors hover:bg-soft-highlight focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary";

interface CrmProposalAccessBlockProps {
  proposal: AdminProposal;
  proposalPin: string | undefined;
  pinHidden: boolean;
  copiedKey: string | null;
  regeneratingPin: boolean;
  onCopy: (key: string, value: string) => void;
  onTogglePinVisibility: () => void;
  onRegeneratePin: () => void;
}

/**
 * Bloco fixo do card com código público, PIN de acesso e valores da proposta.
 * O PIN em claro só aparece se estiver no cache da sessão administrativa.
 */
export function CrmProposalAccessBlock({
  proposal,
  proposalPin,
  pinHidden,
  copiedKey,
  regeneratingPin,
  onCopy,
  onTogglePinVisibility,
  onRegeneratePin,
}: CrmProposalAccessBlockProps) {
  const codeCopyKey = `proposal-code:${proposal.id}`;
  const pinCopyKey = `proposal-pin:${proposal.id}`;
  const isDraft = proposal.status === ProposalStatus.DRAFT;

  return (
    <div
      data-proposal-block={proposal.id}
      className="flex flex-col gap-2 rounded-xs border border-border bg-surface-subtle p-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="min-w-0 break-all font-body text-body-sm text-on-surface"
          title={`Código público ${proposal.publicCode}`}
        >
          <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">
            Proposta{" "}
          </span>
          <span
            data-proposal-code={proposal.id}
            className="font-semibold tabular-nums"
          >
            {proposal.publicCode}
          </span>
        </span>
        <button
          type="button"
          aria-label={`Copiar código da proposta ${proposal.publicCode}`}
          title="Copiar código da proposta"
          onClick={(event) => {
            event.stopPropagation();
            onCopy(codeCopyKey, proposal.publicCode);
          }}
          className={ACTION_BUTTON_CLASS}
        >
          {copiedKey === codeCopyKey ? COPIED_ACTION_LABEL : COPY_ACTION_LABEL}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-body text-body-sm text-on-surface tabular-nums">
          <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">
            PIN de acesso{" "}
          </span>
          <span data-proposal-pin={proposal.id} className="font-semibold">
            {proposalPin ? (pinHidden ? "••••••" : proposalPin) : "—"}
          </span>
        </span>
        {proposalPin ? (
          <span className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`${pinHidden ? "Mostrar" : "Ocultar"} PIN de ${proposal.publicCode}`}
              title={pinHidden ? "Mostrar PIN" : "Ocultar PIN"}
              onClick={(event) => {
                event.stopPropagation();
                onTogglePinVisibility();
              }}
              className={ACTION_BUTTON_CLASS}
            >
              {pinHidden ? "Mostrar" : "Ocultar"}
            </button>
            <button
              type="button"
              aria-label={`Copiar PIN de ${proposal.publicCode}`}
              title="Copiar PIN"
              onClick={(event) => {
                event.stopPropagation();
                onCopy(pinCopyKey, proposalPin);
              }}
              className={ACTION_BUTTON_CLASS}
            >
              {copiedKey === pinCopyKey
                ? COPIED_ACTION_LABEL
                : COPY_ACTION_LABEL}
            </button>
          </span>
        ) : (
          <button
            type="button"
            aria-label={`${isDraft ? "Gerar" : "Regenerar"} PIN de ${proposal.publicCode}`}
            title="Gerar novo PIN para a proposta"
            disabled={regeneratingPin}
            onClick={(event) => {
              event.stopPropagation();
              onRegeneratePin();
            }}
            className={`${ACTION_BUTTON_CLASS} disabled:cursor-wait disabled:opacity-60`}
          >
            {regeneratingPin
              ? "Gerando..."
              : isDraft
                ? "Gerar PIN"
                : "Regenerar PIN"}
          </button>
        )}
      </div>

      {!proposalPin ? (
        <p className="font-body text-body-sm text-on-surface-muted">
          PIN protegido nesta sessão. Gere um novo PIN para exibir e
          compartilhar.
        </p>
      ) : null}

      <dl className="flex flex-col gap-1 border-t border-border pt-2">
        <div className="flex items-center justify-between gap-2">
          <dt className="font-body text-body-sm text-on-surface-muted">
            Valor total
          </dt>
          <dd
            data-proposal-total={proposal.id}
            className="font-label text-label-md text-on-surface tabular-nums"
          >
            {formatCents(proposal.totalCents)}
          </dd>
        </div>
        {proposal.depositCents > 0 ? (
          <div className="flex items-center justify-between gap-2">
            <dt className="font-body text-body-sm text-on-surface-muted">
              Sinal / entrada
            </dt>
            <dd
              data-proposal-deposit={proposal.id}
              className="font-body text-body-sm text-on-surface tabular-nums"
            >
              {formatCents(proposal.depositCents)}
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
