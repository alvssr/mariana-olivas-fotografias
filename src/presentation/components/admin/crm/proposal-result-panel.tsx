import { ProposalStatus } from "@/domain/enums/proposal-status";
import { Badge, type BadgeTone } from "../../ui/badge";
import { Button, ButtonLink } from "../../ui/button";
import type { PreparedResult } from "./use-proposal-prep-modal";

const PROPOSAL_STATUS_META: Record<
  ProposalStatus,
  { label: string; tone: BadgeTone }
> = {
  [ProposalStatus.DRAFT]: { label: "Rascunho", tone: "muted" },
  [ProposalStatus.SENT]: { label: "Enviada", tone: "soft" },
  [ProposalStatus.VIEWED]: { label: "Visualizada", tone: "soft" },
  [ProposalStatus.COUNTER_PROPOSAL]: {
    label: "Contraproposta",
    tone: "soft",
  },
  [ProposalStatus.ACCEPTED]: { label: "Aceita", tone: "primary" },
  [ProposalStatus.DECLINED]: { label: "Recusada", tone: "error" },
  [ProposalStatus.EXPIRED]: { label: "Expirada", tone: "error" },
  [ProposalStatus.CANCELLED]: { label: "Cancelada", tone: "muted" },
};

interface ProposalResultPanelProps {
  result: PreparedResult;
  isDraftResult: boolean;
  isTerminal: boolean;
  issuingPin: boolean;
  copyFeedback: string | null;
  shareMessage: string;
  whatsAppUrl: string;
  onCopy: (label: string, text: string) => Promise<void> | void;
  onIssueNewPin: () => Promise<void> | void;
}

/**
 * Painel de confirmação da proposta preparada: código público, PIN, link,
 * cópia da mensagem completa e envio manual por WhatsApp (sem e-mail).
 */
export function ProposalResultPanel({
  result,
  isDraftResult,
  isTerminal,
  issuingPin,
  copyFeedback,
  shareMessage,
  whatsAppUrl,
  onCopy,
  onIssueNewPin,
}: ProposalResultPanelProps) {
  const { pin } = result;
  const statusMeta = PROPOSAL_STATUS_META[result.status];

  return (
    <section
      aria-label="Proposta pronta para envio"
      className="mt-5 flex flex-col gap-4 rounded-sm border border-primary/40 bg-soft-highlight p-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
        <p className="font-title text-title-md text-on-surface">
          Proposta {result.publicCode} pronta para compartilhar
        </p>
      </div>

      <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-sm border border-border bg-surface p-3">
          <dt className="font-body text-body-sm text-on-surface-muted">
            Código público
          </dt>
          <dd className="break-all font-title text-title-md text-on-surface tabular-nums">
            {result.publicCode}
          </dd>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-2 min-h-11"
            onClick={() => void onCopy("Código", result.publicCode)}
          >
            Copiar código
          </Button>
        </div>

        <div className="rounded-sm border border-border bg-surface p-3">
          <dt className="font-body text-body-sm text-on-surface-muted">
            PIN do cliente
          </dt>
          <dd className="font-title text-title-md text-on-surface tabular-nums">
            {pin ?? "Não emitido"}
          </dd>
          {pin ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="mt-2 min-h-11"
              onClick={() => void onCopy("PIN", pin)}
            >
              Copiar PIN
            </Button>
          ) : isDraftResult ? (
            <p className="mt-2 font-body text-body-sm text-on-surface-muted">
              O PIN será emitido ao enviar a proposta.
            </p>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="mt-2 min-h-11"
              loading={issuingPin}
              disabled={isTerminal}
              onClick={() => void onIssueNewPin()}
            >
              Gerar novo PIN
            </Button>
          )}
        </div>

        <div className="rounded-sm border border-border bg-surface p-3">
          <dt className="font-body text-body-sm text-on-surface-muted">
            Link de acompanhamento
          </dt>
          <dd className="break-all font-body text-body-sm text-primary">
            {result.link}
          </dd>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="min-h-11"
              onClick={() => void onCopy("Link", result.link)}
            >
              Copiar link
            </Button>
            <ButtonLink
              href={result.path}
              target="_blank"
              rel="noopener noreferrer"
              size="sm"
              variant="ghost"
              className="min-h-11"
            >
              Abrir proposta
            </ButtonLink>
          </div>
        </div>
      </dl>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          className="min-h-11"
          onClick={() => void onCopy("Mensagem completa", shareMessage)}
        >
          Copiar link / código / PIN
        </Button>
        <ButtonLink
          href={whatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
          size="sm"
          variant="secondary"
          className="min-h-11"
        >
          Enviar por WhatsApp
        </ButtonLink>
      </div>

      {copyFeedback ? (
        <p role="status" className="font-body text-body-sm text-on-surface">
          {copyFeedback}
        </p>
      ) : null}
    </section>
  );
}
