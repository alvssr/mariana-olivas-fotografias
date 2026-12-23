"use client";

/**
 * Sumário técnico — Setor CRM & Propostas (Bloco 1)
 *
 * Responsabilidades:
 * - `crm-kanban.tsx` (este arquivo): composição visual do Kanban.
 * - `use-crm-kanban.ts`: estado, filtros, transições e modal automático.
 * - `crm-metrics-bar.tsx` / `crm-toolbar.tsx` / `crm-lead-card.tsx`: UI coesa.
 * - `proposal-prep.ts` / `proposal-format.ts` / `proposal-sharing.ts`: regras puras.
 * - `proposal-prep-modal.tsx` + hook/form/result panel: preparo e envio.
 *
 * Fluxo de estado: o hook carrega leads e propostas em paralelo; a busca filtra
 * localmente e agrupa por coluna. Mover para `Proposta Enviada` abre o modal
 * quando não há proposta enviada; somente o sucesso do envio real confirma a
 * transição local e recarrega o CRM. Fechar/cancelar preserva a coluna original.
 *
 * Invariantes: sem envio por e-mail (apenas link + PIN/WhatsApp), valores em
 * centavos inteiros e `ConfirmDialog` antes de salvar/enviar propostas.
 */

import { isWonQuoteStatus } from "@/domain/enums/quote-request-status";
import { Alert } from "../../ui/alert";
import { Card } from "../../ui/card";
import { Spinner } from "../../ui/spinner";
import { CRM_COLUMNS } from "./crm-kanban-columns";
import { CrmAlbumAccess } from "./crm-album-access";
import { CrmLeadCard } from "./crm-lead-card";
import { CrmMetricsBar } from "./crm-metrics-bar";
import { CrmToolbar } from "./crm-toolbar";
import { ProposalPrepModal } from "./proposal-prep-modal";
import { useCrmKanban } from "./use-crm-kanban";

const COLUMN_HEADER_BORDER_HIGHLIGHT = "border-primary/20";
const COLUMN_HEADER_BORDER = "border-border";

/** Compõe os controles, as métricas, as colunas e o modal do CRM. */
export function CrmKanban() {
  const crm = useCrmKanban();

  return (
    <div className="flex flex-col gap-gutter-md p-5 md:p-8">
      <CrmToolbar
        activeCount={crm.activeCount}
        totalCount={crm.quotes.length}
        searchQuery={crm.searchQuery}
        displayQuery={crm.displayQuery}
        filteredCount={crm.filteredQuotes.length}
        loading={crm.loading}
        onSearchQueryChange={crm.setSearchQuery}
        onClearSearch={crm.clearSearch}
        onRefresh={crm.refresh}
      />

      {crm.error ? <Alert tone="error">{crm.error}</Alert> : null}

      <CrmMetricsBar metrics={crm.metrics} />

      {crm.loading && crm.quotes.length === 0 ? (
        <Card className="flex items-center justify-center gap-3 p-8 font-body text-body-md text-on-surface-muted">
          <Spinner />
          Carregando CRM...
        </Card>
      ) : crm.quotes.length === 0 ? (
        <Card className="p-6 font-body text-body-md text-on-surface-muted">
          Nenhuma solicitação de orçamento registrada ainda. Os leads enviados
          pelo formulário público aparecerão aqui.
        </Card>
      ) : (
        <div role="region" aria-label="Quadro de orçamentos" tabIndex={0} className="min-w-0 overflow-x-auto pb-2">
          <div className="grid grid-cols-[minmax(300px,1fr)] items-start gap-gutter-md md:grid-cols-[repeat(2,minmax(300px,1fr))] xl:grid-flow-col xl:auto-cols-[minmax(300px,1fr)] xl:grid-cols-none">
            {CRM_COLUMNS.map((column) => {
              const items = crm.grouped.get(column.status) ?? [];
              return (
                <section
                  key={column.status}
                  aria-label={column.label}
                  className={
                    column.highlight
                      ? "flex flex-col gap-3 rounded-sm border border-primary bg-soft-highlight p-3"
                      : "flex flex-col gap-3 rounded-sm border border-border bg-surface-subtle p-3"
                  }
                >
                  <header
                    className={
                      column.highlight
                        ? `flex items-center justify-between gap-2 border-b px-1 pb-2 ${COLUMN_HEADER_BORDER_HIGHLIGHT}`
                        : `flex items-center justify-between gap-2 border-b px-1 pb-2 ${COLUMN_HEADER_BORDER}`
                    }
                  >
                    <h2
                      className={
                        column.highlight
                          ? "font-title text-title-md text-on-soft-highlight"
                          : "font-title text-title-md text-on-surface"
                      }
                    >
                      {column.label}
                    </h2>
                    <span
                      className={
                        column.highlight
                          ? "rounded-xs border border-primary bg-primary px-2 py-0.5 font-label text-label-sm text-on-primary tabular-nums"
                          : "rounded-xs border border-border bg-surface px-2 py-0.5 font-label text-label-sm text-on-surface-muted tabular-nums"
                      }
                    >
                      {items.length}
                    </span>
                  </header>

                  {items.length === 0 ? (
                    <p className="px-1 py-3 font-body text-body-sm text-on-surface-muted">
                      Nenhum lead nesta etapa.
                    </p>
                  ) : (
                    items.map((quote) => {
                      const busy = crm.busyId === quote.id;
                      const proposal = crm.proposalsById.get(
                        quote.linkedProposalId ?? "",
                      );
                      const proposalPin = proposal
                        ? crm.proposalPins[proposal.id]
                        : undefined;
                      const pinHidden = proposal
                        ? crm.hiddenPins[proposal.id] === true
                        : false;
                      return (
                        <CrmLeadCard
                          key={quote.id}
                          quote={quote}
                          albumAccess={isWonQuoteStatus(quote.status) ? (
                            <CrmAlbumAccess
                              quote={quote}
                              albums={crm.privateAlbums}
                              onSaved={crm.refresh}
                              copyText={crm.copyText}
                              copiedKey={crm.copiedKey}
                            />
                          ) : null}
                          column={column}
                          proposal={proposal}
                          proposalPin={proposalPin}
                          pinHidden={pinHidden}
                          copiedKey={crm.copiedKey}
                          busy={busy}
                          disabled={crm.busyId !== null && !busy}
                          regeneratingPin={
                            proposal
                              ? crm.regeneratingPinId === proposal.id
                              : false
                          }
                          onCopy={(key, value) => {
                            void crm.copyText(key, value);
                          }}
                          onTogglePinVisibility={() => {
                            if (proposal) {
                              crm.setPinVisibility(proposal.id, !pinHidden);
                            }
                          }}
                          onRegeneratePin={() => {
                            if (proposal) void crm.regeneratePin(proposal);
                          }}
                          onOpenProposal={() => crm.openProposalModal(quote)}
                          onMove={(status) => {
                            void crm.moveQuote(quote, status);
                          }}
                        />
                      );
                    })
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}

      {crm.proposalModalQuote ? (
        <ProposalPrepModal
          key={crm.proposalModalQuote.id}
          quote={crm.proposalModalQuote}
          proposal={crm.modalProposal}
          onClose={crm.closeProposalModal}
          onSaved={crm.handleProposalSaved}
          onProposalSent={crm.handleProposalSent}
          onProposalAccess={crm.handleProposalAccess}
        />
      ) : null}
    </div>
  );
}
