import { faCommentDots } from "@fortawesome/free-solid-svg-icons";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import type { AdminQuoteRequest } from "@/application/dtos/admin";
import type { AdminProposal } from "@/application/dtos/proposals";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { getPreviousQuoteStatus, QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { formatPhoneBr } from "@/domain/value-objects/phone";
import { AdminIcon } from "../shell/admin-icon";
import { Button, ButtonLink } from "../../ui/button";
import { cn } from "../../ui/cn";
import type { ColumnDefinition } from "./crm-kanban-columns";
import {
  formatLeadDate,
  relativeCreated,
} from "./crm-kanban-helpers";
import { CrmProposalAccessBlock } from "./crm-proposal-access-block";
import {
  cardProposalCtaLabel,
  isProposalPrepColumn,
} from "./proposal-prep";
import { buildProposalWhatsAppUrl } from "./proposal-sharing";

const COPY_PROTOCOL_PREFIX = "protocol:";
const INTERACTIVE_SELECTOR = "a,button,input,select,textarea";

/**
 * Friendly opener for accepted proposals; otherwise returns undefined so the
 * link opens WhatsApp without a prefilled message.
 */
// shortcut: accepted status is the only deposit signal in the admin proposal DTO; add a paid-deposit flag when the CRM must distinguish pending deposits.
function acceptedProposalMessage(
  quote: AdminQuoteRequest,
  proposal: AdminProposal | undefined,
): string | undefined {
  if (proposal?.status !== ProposalStatus.ACCEPTED) return undefined;
  return `Olá, ${quote.clientName}! Aqui é da Mariana Olivas Fotografias. Confirmamos o aceite da proposta ${proposal.publicCode} e o pagamento do sinal — vamos combinar os próximos passos da reserva?`;
}

interface CrmLeadCardProps {
  quote: AdminQuoteRequest;
  albumAccess?: ReactNode;
  column: ColumnDefinition;
  proposal: AdminProposal | undefined;
  proposalPin: string | undefined;
  pinHidden: boolean;
  copiedKey: string | null;
  busy: boolean;
  disabled: boolean;
  regeneratingPin: boolean;
  onCopy: (key: string, value: string) => void;
  onTogglePinVisibility: () => void;
  onRegeneratePin: () => void;
  onOpenProposal: () => void;
  onMove: (status: QuoteRequestStatus) => void;
}

/**
 * Card do lead no Kanban: protocolo copiável, bloco da proposta (código/PIN/
 * valores), dados do cliente, link público e ações de transição/CTA.
 */
export function CrmLeadCard({
  quote,
  albumAccess,
  column,
  proposal,
  proposalPin,
  pinHidden,
  copiedKey,
  busy,
  disabled,
  regeneratingPin,
  onCopy,
  onTogglePinVisibility,
  onRegeneratePin,
  onOpenProposal,
  onMove,
}: CrmLeadCardProps) {
  const canPrepare = isProposalPrepColumn(column.status);
  const previousStatus = getPreviousQuoteStatus(quote.status, proposal?.status);
  const protocolCopyKey = `${COPY_PROTOCOL_PREFIX}${quote.id}`;

  function handleCardClick(event: MouseEvent<HTMLElement>) {
    if (!canPrepare) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(INTERACTIVE_SELECTOR)
    ) {
      return;
    }
    onOpenProposal();
  }

  function handleCardKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!canPrepare) return;
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpenProposal();
    }
  }

  return (
    <article
      data-protocol={quote.id}
      role={canPrepare ? "button" : undefined}
      tabIndex={canPrepare ? 0 : undefined}
      aria-label={
        canPrepare
          ? `${cardProposalCtaLabel(Boolean(proposal))} — ${quote.clientName}`
          : undefined
      }
      onClick={handleCardClick}
      onKeyDown={handleCardKeyDown}
      className={cn(
        "flex flex-col gap-2 rounded-sm border bg-surface p-3.5",
        column.highlight ? "border-primary/40" : "border-border",
        canPrepare && "cursor-pointer",
      )}
    >
      <span className="font-label text-label-sm uppercase tracking-wider text-primary">
        {quote.eventType}
      </span>

      <div className="flex items-center justify-between gap-2 rounded-xs border border-border bg-surface-subtle px-2 py-1">
        <span
          className="min-w-0 truncate font-body text-body-sm text-on-surface"
          title={`Protocolo ${quote.id}`}
        >
          <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-muted">
            Protocolo{" "}
          </span>
          <span className="tabular-nums">{quote.id}</span>
        </span>
        <button
          type="button"
          aria-label={`Copiar protocolo ${quote.id}`}
          title="Copiar protocolo"
          onClick={(event) => {
            event.stopPropagation();
            onCopy(protocolCopyKey, quote.id);
          }}
          className="shrink-0 rounded-xs border border-border bg-surface px-2 py-1 font-label text-label-sm text-primary transition-colors hover:bg-soft-highlight focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
        >
          {copiedKey === protocolCopyKey ? "Copiado" : "Copiar"}
        </button>
      </div>

      {proposal ? (
        <CrmProposalAccessBlock
          proposal={proposal}
          proposalPin={proposalPin}
          pinHidden={pinHidden}
          copiedKey={copiedKey}
          regeneratingPin={regeneratingPin}
          onCopy={onCopy}
          onTogglePinVisibility={onTogglePinVisibility}
          onRegeneratePin={onRegeneratePin}
        />
      ) : null}
      {albumAccess}

      <h3 className="font-title text-title-md text-on-surface">
        {quote.clientName}
      </h3>
      <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
        {formatLeadDate(quote.eventDate)}{quote.eventTime ? ` às ${quote.eventTime}` : ""} · {quote.location}
      </p>
      {quote.message ? (
        <p className="line-clamp-2 font-body text-body-sm text-on-surface-muted">
          {quote.message}
        </p>
      ) : null}

      <div className="flex flex-col gap-1 border-t border-border pt-2 font-body text-body-sm text-on-surface-muted">
        <a
          href={`mailto:${quote.email}`}
          className="truncate hover:text-primary hover:underline"
        >
          {quote.email}
        </a>
        <a
          href={buildProposalWhatsAppUrl(
            quote.phone,
            acceptedProposalMessage(quote, proposal),
          )}
          target="_blank"
          rel="noopener noreferrer"
          title="Abrir conversa no WhatsApp"
          className="inline-flex min-h-11 w-fit items-center gap-1.5 tabular-nums underline-offset-4 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
        >
          <AdminIcon icon={faCommentDots} className="shrink-0" />
          {formatPhoneBr(quote.phone)}
        </a>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
        <span className="font-body text-body-sm text-on-surface-muted">
          {relativeCreated(quote.createdAt)}
        </span>
        {quote.linkedProposalId ? (
          <a
            href={`/proposta/${encodeURIComponent(quote.linkedProposalId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-label text-label-sm text-primary hover:underline"
          >
            Ver proposta
          </a>
        ) : null}
      </div>

      {proposal?.counterProposalMessage ? (
        <p className="whitespace-pre-wrap break-words font-body text-body-sm text-on-surface">
          {proposal.counterProposalMessage}
        </p>
      ) : null}

      {proposal &&
      proposal.status !== ProposalStatus.CANCELLED &&
      proposal.status !== ProposalStatus.DRAFT ? (
        <a
          className="break-all text-body-sm text-primary underline"
          href={`/proposta/${encodeURIComponent(proposal.publicCode)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Link do cliente · {proposal.publicCode}
        </a>
      ) : null}

      {canPrepare ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="min-h-11 w-full"
          disabled={disabled}
          onClick={onOpenProposal}
        >
          {cardProposalCtaLabel(Boolean(proposal))}
        </Button>
      ) : null}

      {proposal?.status === ProposalStatus.ACCEPTED ? (
        <ButtonLink
          href={`/admin/crm/contratos/${encodeURIComponent(proposal.id)}`}
          prefetch={false}
          size="sm"
          variant="secondary"
          className="min-h-11 w-full"
        >
          Editar contrato
        </ButtonLink>
      ) : null}

      {column.next.length > 0 || previousStatus ? (
        <div className="flex flex-col gap-2 border-t border-border pt-2">
          {column.next.map((transition) => (
            <Button
              key={transition.status}
              type="button"
              size="sm"
              variant={
                transition.status === QuoteRequestStatus.LOST
                  ? "ghost"
                  : "secondary"
              }
              className="min-h-11 w-full"
              loading={busy}
              disabled={disabled}
              onClick={() => onMove(transition.status)}
            >
              {transition.label}
            </Button>
          ))}
          {previousStatus && (
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11 self-start"
              loading={busy}
              disabled={disabled}
              onClick={() => onMove(previousStatus)}
            >
              ← Voltar etapa
            </Button>
          )}
        </div>
      ) : null}
    </article>
  );
}
