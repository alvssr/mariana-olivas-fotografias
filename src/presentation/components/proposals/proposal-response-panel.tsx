import { useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import {
  acceptProposalOutputSchema,
  counterProposalOutputSchema,
  declineProposalOutputSchema,
  type AcceptProposalOutput,
  type GetProposalOutput,
} from "@/application/dtos/proposals";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { formatCurrency, formatDateTime } from "./proposal-display-format";

type PaymentChoice = "PIX" | "CREDIT_CARD";

const PAYMENT_OPTIONS: Array<{
  value: PaymentChoice;
  label: string;
  description: string;
}> = [
  {
    value: "PIX",
    label: "Pix",
    description: "Confirmação imediata do sinal.",
  },
  {
    value: "CREDIT_CARD",
    label: "Cartão de crédito",
    description: "Cobrança na fatura do cartão.",
  },
];

const emailSchema = z.email("Informe um e-mail válido.");

interface ApiErrorBody {
  error?: string;
  message?: string;
}

function createIdempotencyKey(proposalId: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `proposal-${proposalId}-${random}`.slice(0, 200);
}

/** Exibe e registra a resposta do cliente à proposta comercial. */
export function ProposalResponsePanel({ proposal, pin, onUpdate }: {
  proposal: GetProposalOutput;
  pin: string;
  onUpdate: (changes: Partial<GetProposalOutput>) => void;
}) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentChoice>("PIX");
  const [customerEmail, setCustomerEmail] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<AcceptProposalOutput | null>(null);
  const [counterMessage, setCounterMessage] = useState("");
  const [counterSending, setCounterSending] = useState(false);
  const [counterError, setCounterError] = useState<string | null>(null);
  const [declineConfirmOpen, setDeclineConfirmOpen] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  function markExpired(response: Response): boolean {
    if (response.status !== 410) return false;
    onUpdate({ expired: true });
    return true;
  }

  async function handleAccept() {
    if (!canAccept || accepting || counterSending || declining) return;

    const email = customerEmail.trim();
    if (email && !emailSchema.safeParse(email).success) {
      setAcceptError("Informe um e-mail válido ou deixe o campo em branco.");
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey(proposal.id);
    }

    setAccepting(true);
    setAcceptError(null);

    try {
      const response = await fetch("/api/proposals/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-proposal-pin": pin },
        body: JSON.stringify({
          proposalId: proposal.id,
          paymentMethod,
          idempotencyKey: idempotencyKeyRef.current,
          ...(email ? { customerEmail: email } : {}),
        }),
      });

      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        if (markExpired(response)) return;
        const errorBody = (body ?? {}) as ApiErrorBody;
        setAcceptError(
          errorBody.message ??
            "Não foi possível registrar o aceite agora. Tente novamente.",
        );
        return;
      }

      const parsed = acceptProposalOutputSchema.safeParse(body);
      if (!parsed.success) {
        setAcceptError(
          "Recebemos uma resposta inesperada do servidor. Tente novamente.",
        );
        return;
      }

      setAccepted(parsed.data);
      onUpdate({
        status: parsed.data.proposalStatus,
        acceptedAt: new Date().toISOString(),
      });
    } catch {
      setAcceptError(
        "Falha de conexão ao registrar o aceite. Verifique sua internet e tente novamente.",
      );
    } finally {
      setAccepting(false);
    }
  }

  async function handleCounter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCounter || accepting || counterSending || declining) return;
    const message = counterMessage.trim();
    if (message.length < 10) {
      setCounterError("Descreva o ajuste desejado com pelo menos 10 caracteres.");
      return;
    }
    setCounterSending(true);
    setCounterError(null);
    try {
      const response = await fetch("/api/proposals/counter", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-proposal-pin": pin },
        body: JSON.stringify({ publicCode: proposal.publicCode, message }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        if (markExpired(response)) return;
        setCounterError((body as ApiErrorBody | null)?.message ?? "Não foi possível enviar a contraproposta.");
        return;
      }
      const parsed = counterProposalOutputSchema.safeParse(body);
      if (!parsed.success) {
        setCounterError("Resposta inesperada ao enviar a contraproposta.");
        return;
      }
      setCounterMessage("");
      onUpdate({
        status: parsed.data.status,
        counterProposalMessage: parsed.data.message,
        counterProposedAt: parsed.data.counterProposedAt,
      });
    } catch {
      setCounterError("Falha de conexão ao enviar a contraproposta. Tente novamente.");
    } finally {
      setCounterSending(false);
    }
  }

  async function handleDecline() {
    if (!canCounter || declining || accepting || counterSending) return;
    setDeclining(true);
    setDeclineError(null);
    try {
      const response = await fetch("/api/proposals/decline", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-proposal-pin": pin },
        body: JSON.stringify({ proposalId: proposal.id }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        if (markExpired(response)) return;
        setDeclineError(
          (body as ApiErrorBody | null)?.message ??
            "Não foi possível registrar a recusa agora. Tente novamente.",
        );
        return;
      }
      const parsed = declineProposalOutputSchema.safeParse(body);
      if (!parsed.success) {
        setDeclineError("Resposta inesperada ao registrar a recusa.");
        return;
      }
      onUpdate({ status: parsed.data.status });
    } catch {
      setDeclineError(
        "Falha de conexão ao registrar a recusa. Verifique sua internet e tente novamente.",
      );
    } finally {
      setDeclineConfirmOpen(false);
      setDeclining(false);
    }
  }

  const canCounter = Boolean(pin) && !proposal.expired &&
    (proposal.status === "SENT" || proposal.status === "VIEWED");
  const canAccept = canCounter && proposal.depositCents > 0;
  const awaitingCounterReview = !proposal.expired && proposal.status === "COUNTER_PROPOSAL";
  const adminPreview = !proposal.expired && !pin && (proposal.status === "SENT" || proposal.status === "VIEWED");
  const isAccepted = proposal.status === "ACCEPTED";
  const isDeclined = proposal.status === "DECLINED";

  return (
    <>
      <aside className="flex flex-col gap-4 lg:col-span-5 lg:sticky lg:top-28">
        <Card className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-1">
            <p className="font-label text-label-md uppercase tracking-[0.2em] text-on-surface-muted">
              Investimento
            </p>
            <p className="font-display text-headline-lg text-on-surface tabular-nums">
              {formatCurrency(proposal.totalCents)}
            </p>
            <p className="font-body text-body-sm text-on-surface-muted">
              Sinal de {formatCurrency(proposal.depositCents)} para confirmar
              a reserva.
            </p>
          </div>

          {isAccepted ? (
            <div className="flex flex-col gap-4 border-t border-border pt-5">
              <Alert tone="info" title="Aceite confirmado">
                <p>
                  {proposal.acceptedAt
                    ? `Sua proposta foi aceita em ${formatDateTime(proposal.acceptedAt)}.`
                    : "Sua proposta já foi aceita."}{" "}
                  O estúdio entrará em contato com os próximos passos da
                  reserva.
                </p>
              </Alert>

              {accepted ? (
                <>
                  <dl className="flex flex-col gap-2 font-body text-body-sm text-on-surface-muted">
                    <div className="flex items-center justify-between gap-3">
                      <dt>Pedido</dt>
                      <dd className="break-all text-on-surface tabular-nums">
                        {accepted.orderId}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt>Transação</dt>
                      <dd className="break-all text-on-surface tabular-nums">
                        {accepted.transactionId}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt>Sinal</dt>
                      <dd className="text-on-surface tabular-nums">
                        {formatCurrency(accepted.amountCents)}
                      </dd>
                    </div>
                  </dl>
                  {accepted.duplicate ? (
                    <p className="font-body text-body-sm text-on-surface-muted">
                      Este aceite já havia sido registrado — nenhuma nova
                      cobrança foi gerada.
                    </p>
                  ) : null}
                  {accepted.checkoutUrl ? (
                    <ButtonLink
                      href={accepted.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      size="lg"
                      fullWidth
                    >
                      Ir para o pagamento
                    </ButtonLink>
                  ) : null}
                </>
              ) : null}
            </div>
          ) : canAccept ? (
            <div className="flex flex-col gap-4 border-t border-border pt-5">
              <fieldset className="flex flex-col gap-3">
                <legend className="font-title text-title-md text-on-surface">
                  Forma de pagamento do sinal
                </legend>
                <div className="flex flex-col gap-2">
                  {PAYMENT_OPTIONS.map((option) => {
                    const selected = paymentMethod === option.value;
                    return (
                      <label
                        key={option.value}
                        className={cn(
                          "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-sm border p-3 transition-colors duration-200 focus-within:ring-2 focus-within:ring-primary",
                          selected
                            ? "border-primary bg-soft-highlight"
                            : "border-border bg-surface hover:border-primary",
                        )}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={option.value}
                          checked={selected}
                          onChange={() => {
                            setPaymentMethod(option.value);
                            setAcceptError(null);
                          }}
                          className="mt-0.5 size-4 accent-primary"
                        />
                        <span className="flex flex-col">
                          <span className="font-title text-title-md text-on-surface">
                            {option.label}
                          </span>
                          <span className="font-body text-body-sm text-on-surface-muted">
                            {option.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <Input
                label="E-mail para recibo (opcional)"
                name="customerEmail"
                type="email"
                value={customerEmail}
                onChange={(event) => {
                  setCustomerEmail(event.target.value);
                  setAcceptError(null);
                }}
                autoComplete="email"
                placeholder="voce@email.com"
                hint="Usado apenas para enviar o comprovante do sinal."
              />

              {acceptError ? (
                <Alert tone="error">
                  <p>{acceptError}</p>
                </Alert>
              ) : null}

              <Button
                size="lg"
                fullWidth
                loading={accepting}
                  disabled={counterSending || declining}
                onClick={handleAccept}
              >
                {accepting
                  ? "Registrando aceite..."
                  : `Aceitar e pagar ${formatCurrency(proposal.depositCents)}`}
              </Button>
              <p className="font-body text-body-sm text-on-surface-muted">
                Ao aceitar, você concorda com os termos desta proposta e
                autoriza a emissão da cobrança do sinal.
              </p>
            </div>
          ) : awaitingCounterReview || adminPreview ? null : (
            <div className="border-t border-border pt-5">
              {proposal.expired ? (
                <Alert tone="error" title="Proposta expirada">
                  <p>
                    Esta proposta expirou em{" "}
                    {formatDateTime(proposal.expiresAt)}. Fale com o estúdio
                    para emitir uma nova versão.
                  </p>
                </Alert>
              ) : isDeclined ? (
                <Alert tone="error" title="Proposta recusada">
                  <p>
                    Sua recusa foi registrada e o estúdio foi informado. Se
                    quiser retomar, fale com a Mariana para emitir uma nova
                    proposta.
                  </p>
                </Alert>
              ) : proposal.depositCents === 0 ? (
                <Alert tone="info" title="Proposta sem sinal">
                  <p>
                    Esta proposta não possui sinal configurado. Combine o
                    aceite diretamente com o estúdio.
                  </p>
                </Alert>
              ) : proposal.status === "DRAFT" ? (
                <Alert tone="info" title="Proposta em preparação">
                  <p>
                    Esta proposta ainda está em preparação e não pode ser
                    aceita neste momento.
                  </p>
                </Alert>
              ) : (
                <Alert tone="info" title="Proposta indisponível">
                  <p>
                    Esta proposta não está mais disponível para aceite. Fale
                    com o estúdio para mais detalhes.
                  </p>
                </Alert>
              )}
            </div>
          )}
        </Card>
        {awaitingCounterReview ? (
          <Alert tone="info" title="Contraproposta enviada">
            <p>{proposal.counterProposalMessage}</p>
            <p>O estúdio vai analisar seu pedido.</p>
          </Alert>
        ) : canCounter ? (
          <Card className="p-6">
            <form className="flex flex-col gap-4" onSubmit={handleCounter}>
              <Textarea
                label="Ajustes solicitados"
                name="counterProposalMessage"
                required
                minLength={10}
                maxLength={2000}
                value={counterMessage}
                onChange={(event) => {
                  setCounterMessage(event.target.value);
                  setCounterError(null);
                }}
              />
                <Button type="submit" variant="secondary" loading={counterSending} disabled={accepting || declining}>
                Enviar contraproposta
              </Button>
            </form>
          </Card>
        ) : null}
        {counterError ? <Alert tone="error">{counterError}</Alert> : null}
        {declineError ? <Alert tone="error">{declineError}</Alert> : null}
        {canCounter && !awaitingCounterReview ? (
          <Card className="flex flex-col gap-3 p-6">
            <p className="font-body text-body-sm text-on-surface-muted">
              Não deseja seguir com esta proposta? Registre sua recusa e o
              estúdio será avisado imediatamente.
            </p>
            <Button
              variant="danger"
              className="min-h-11"
              disabled={accepting || counterSending || declining}
              onClick={() => {
                setDeclineError(null);
                setDeclineConfirmOpen(true);
              }}
            >
              Recusar proposta
            </Button>
          </Card>
        ) : null}
      </aside>

      <ConfirmDialog
        open={declineConfirmOpen}
        title="Recusar proposta?"
        description="Ao recusar, a proposta será marcada como recusada e o lead será movido para Perdido no CRM do estúdio."
        confirmLabel="Confirmar recusa"
        cancelLabel="Cancelar"
        tone="danger"
        loading={declining}
        onConfirm={() => void handleDecline()}
        onCancel={() => {
          if (!declining) setDeclineConfirmOpen(false);
        }}
      />
    </>
  );
}
