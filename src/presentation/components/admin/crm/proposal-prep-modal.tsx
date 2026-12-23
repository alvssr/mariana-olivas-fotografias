"use client";

import { Alert } from "../../ui/alert";
import { Button } from "../../ui/button";
import { ConfirmDialog } from "../../ui/confirm-dialog";
import { Spinner } from "../../ui/spinner";
import { formatCents, formatEventDate } from "./proposal-format";
import { ProposalFormFields } from "./proposal-form-fields";
import { ProposalResultPanel } from "./proposal-result-panel";
import { useProposalPrepModal, type ProposalPrepModalProps } from "./use-proposal-prep-modal";

export type { ProposalPrepModalProps } from "./use-proposal-prep-modal";

/** Exibe o planejamento, confirma a operação e apresenta os dados para compartilhar. */
export function ProposalPrepModal(props: ProposalPrepModalProps) {
  const { quote, proposal, onClose } = props;
  const {
    values,
    moneyText,
    totals,
    validationErrors,
    savedProposalId,
    result,
    confirmAction,
    submitting,
    issuingPin,
    error,
    copyFeedback,
    isTerminal,
    isDraftResult,
    draftLabel,
    shareMessage,
    whatsAppUrl,
    setField,
    setMoney,
    setDepositPercent,
    requestSubmit,
    handleIssueNewPin,
    copyText,
    confirmSubmit,
    cancelConfirm,
  } = useProposalPrepModal(props);
  const eventDate = formatEventDate(quote.eventDate);

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-on-surface/45 p-4 md:p-8"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="proposal-prep-title"
        className="my-4 w-full max-w-4xl rounded-sm border border-border bg-surface p-5 shadow-xl md:p-8"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div className="flex flex-col gap-1">
            <p className="font-label text-label-sm uppercase tracking-[0.2em] text-on-surface-muted">
              {quote.clientName} · {quote.eventType}
            </p>
            <h2
              id="proposal-prep-title"
              className="font-headline text-headline-md text-on-surface"
            >
              {proposal || savedProposalId
                ? "Editar / Enviar proposta"
                : "Preparar proposta"}
            </h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              {eventDate}{quote.eventTime ? ` às ${quote.eventTime}` : ""} ·{" "}
              {quote.location}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-h-11"
            disabled={submitting}
            onClick={onClose}
          >
            Fechar
          </Button>
        </header>

        {error ? (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        ) : null}

        {result ? (
          <ProposalResultPanel
            result={result}
            isDraftResult={isDraftResult}
            isTerminal={isTerminal}
            issuingPin={issuingPin}
            copyFeedback={copyFeedback}
            shareMessage={shareMessage}
            whatsAppUrl={whatsAppUrl}
            onCopy={copyText}
            onIssueNewPin={handleIssueNewPin}
          />
        ) : null}

        <section className="mt-5 rounded-sm border border-border bg-soft-highlight p-4">
          <h3 className="font-title text-title-md text-on-surface">Contexto do lead</h3>
          <p className="mt-1 font-body text-body-sm text-on-surface-muted">Preferências e observações enviadas pelo cliente</p>
          <p className="mt-2 whitespace-pre-line break-words font-body text-body-md text-on-surface">
            {quote.message || "Nenhuma preferência ou observação informada."}
          </p>
        </section>

        <form
          className="mt-5 flex flex-col gap-6"
          onSubmit={(event) => event.preventDefault()}
          noValidate
        >
          <ProposalFormFields
            eventDate={eventDate}
            showLegacyScope={Boolean(proposal?.scopeNotes)}
            values={values}
            moneyText={moneyText}
            totals={totals}
            setField={setField}
            setMoney={setMoney}
            setDepositPercent={setDepositPercent}
          />

          {validationErrors.length > 0 ? (
            <p className="font-body text-body-sm text-on-surface-muted">
              {validationErrors[0]}
            </p>
          ) : null}

          <footer className="flex flex-wrap justify-end gap-3 border-t border-border pt-5">
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={submitting}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              loading={submitting && confirmAction === "draft"}
              disabled={submitting || isTerminal}
              onClick={() => requestSubmit("draft")}
            >
              {draftLabel}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              loading={submitting && confirmAction === "send"}
              disabled={submitting || isTerminal}
              onClick={() => requestSubmit("send")}
            >
              Gerar e enviar proposta
            </Button>
          </footer>
        </form>

        {submitting ? (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 font-body text-body-sm text-on-surface-muted"
          >
            <Spinner /> Salvando proposta...
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        title={
          confirmAction === "send"
            ? "Confirmar envio da proposta?"
            : "Confirmar salvamento da proposta?"
        }
        description={
          confirmAction === "send"
            ? `A proposta de ${quote.clientName} no valor de ${formatCents(totals.totalCents)} será gerada/atualizada, enviada e o lead será movido para "Proposta Enviada".`
            : `A proposta de ${quote.clientName} no valor de ${formatCents(totals.totalCents)} será salva como rascunho/atualização e vinculada ao lead, sem mover o card no CRM.`
        }
        confirmLabel={confirmAction === "send" ? "Confirmar envio" : "Confirmar"}
        cancelLabel="Cancelar"
        loading={submitting}
        onConfirm={confirmSubmit}
        onCancel={cancelConfirm}
      />
    </div>
  );
}
