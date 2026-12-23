import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  acceptProposalInputSchema,
  acceptProposalOutputSchema,
  counterProposalOutputSchema,
  declineProposalOutputSchema,
  proposalDepositOutputSchema,
  type AcceptProposalOutput,
  type GetProposalOutput,
} from "@/application/dtos/proposals";
import { Alert } from "../ui/alert";
import type { CheckoutMethod } from "@/application/dtos/checkout-payment";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { ConfirmDialog } from "../ui/confirm-dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { formatCurrency, formatDateTime } from "./proposal-display-format";
import { PhoneInput } from "../ui/phone-input";
import { CardFields, clearCardFields, digits, formatDocument, PaymentMethods, readCardFields } from "../payments/checkout-payment-fields";
import { PaymentInstructions } from "../payments/payment-instructions";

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
  const [paymentMethod, setPaymentMethod] = useState<CheckoutMethod>("PIX");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<AcceptProposalOutput | null>(null);
  const [deposit, setDeposit] = useState<ReturnType<typeof proposalDepositOutputSchema.parse> | null>(null);
  const [offerPix, setOfferPix] = useState(false);
  const [quoteVersion, setQuoteVersion] = useState(0);
  const [counterMessage, setCounterMessage] = useState("");
  const [counterSending, setCounterSending] = useState(false);
  const [counterError, setCounterError] = useState<string | null>(null);
  const [declineConfirmOpen, setDeclineConfirmOpen] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const submitting = useRef(false);
  const isAccepted = proposal.status === "ACCEPTED";
  const payment = deposit?.payment ?? accepted?.payment;
  const hasPayment = Boolean(payment);

  useEffect(() => {
    if (!isAccepted || !pin) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let errors = 0;
    async function poll() {
      if (controller.signal.aborted) return;
      if (!document.hidden) {
        try {
          const response = await fetch("/api/proposals/deposit", {
            method: "POST", headers: { "Content-Type": "application/json", "x-proposal-pin": pin },
            body: JSON.stringify({ proposalId: proposal.id, includePayment: !hasPayment }),
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
          });
          if ([403, 404].includes(response.status)) return;
          if (!response.ok) throw new Error();
          const current = proposalDepositOutputSchema.parse(await response.json());
          setDeposit((previous) => ({ ...current, payment: current.payment ?? previous?.payment }));
          if (current.status !== "PENDING") return;
          errors = 0;
        } catch {
          if (++errors >= 3) return;
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 10_000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [isAccepted, hasPayment, pin, proposal.id]);

  function markExpired(response: Response): boolean {
    if (response.status !== 410) return false;
    onUpdate({ expired: true });
    return true;
  }

  async function handleAccept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canAccept || submitting.current || counterSending || declining) return;
    const form = event.currentTarget;
    const email = customerEmail.trim();
    const card = paymentMethod === "CREDIT_CARD" ? readCardFields(form) : undefined;
    if (card && card.installments > 1 && !card.installmentTotalCents) {
      setAcceptError("Confira o total do parcelamento antes de pagar.");
      return;
    }
    const storageKey = `proposal-deposit:${proposal.id}`;
    const key = idempotencyKeyRef.current ?? sessionStorage.getItem(storageKey) ?? createIdempotencyKey(proposal.id);
    const parsedInput = acceptProposalInputSchema.safeParse({
      proposalId: proposal.id, paymentMethod, idempotencyKey: key,
      customerEmail: email || undefined, customerName: customerName.trim() || undefined,
      phone: phone || undefined, cpfCnpj: digits(cpfCnpj) || undefined, card,
    });
    if (!parsedInput.success) {
      setAcceptError("Confira os dados do pagador e do meio de pagamento.");
      return;
    }

    idempotencyKeyRef.current = key;
    sessionStorage.setItem(storageKey, key);
    submitting.current = true;
    setAccepting(true);
    setAcceptError(null);
    setOfferPix(false);

    try {
      const pendingResponse = fetch("/api/proposals/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-proposal-pin": pin },
        body: JSON.stringify(parsedInput.data),
        signal: AbortSignal.timeout(card ? 115_000 : 35_000),
      });
      if (card) clearCardFields(form);
      const response = await pendingResponse;

      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        if (markExpired(response)) return;
        const errorBody = (body ?? {}) as ApiErrorBody;
        if (errorBody.error === "INSTALLMENT_QUOTE_CHANGED") setQuoteVersion((value) => value + 1);
        if (errorBody.error === "PAYMENT_CHARGE_NOT_CREATED" || errorBody.error === "CARD_DECLINED" ||
            errorBody.error === "CARD_UNAVAILABLE") {
          idempotencyKeyRef.current = null;
          sessionStorage.removeItem(storageKey);
          setOfferPix(errorBody.error !== "PAYMENT_CHARGE_NOT_CREATED");
        }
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
      sessionStorage.removeItem(storageKey);
      onUpdate({
        status: parsed.data.proposalStatus,
        acceptedAt: new Date().toISOString(),
      });
    } catch {
      setAcceptError(
        "Falha de conexão ao registrar o aceite. Verifique sua internet e tente novamente.",
      );
    } finally {
      submitting.current = false;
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
                      <dt>{accepted.installmentFeeCents ? "Total do sinal no cartão" : "Sinal"}</dt>
                      <dd className="text-on-surface tabular-nums">
                        {formatCurrency(accepted.amountCents)}
                      </dd>
                    </div>
                    {Boolean(accepted.installmentFeeCents) && <div className="flex items-center justify-between gap-3">
                      <dt>Taxa de parcelamento incluída</dt>
                      <dd>{formatCurrency(accepted.installmentFeeCents ?? 0)}</dd>
                    </div>}
                  </dl>
                  {accepted.duplicate ? (
                    <p className="font-body text-body-sm text-on-surface-muted">
                      Este aceite já havia sido registrado — nenhuma nova
                      cobrança foi gerada.
                    </p>
                  ) : null}
                </>
              ) : null}
              {(deposit || accepted) && <p role="status">{deposit?.status === "PAID" ? "Pagamento do sinal confirmado."
                : deposit?.status === "UNAVAILABLE" ? "A cobrança do sinal está indisponível."
                : "Aguardando confirmação do pagamento do sinal."}</p>}
              {(!deposit || deposit.status === "PENDING") && payment && <PaymentInstructions payment={payment} />}
            </div>
          ) : canAccept ? (
            <form className="flex flex-col gap-4 border-t border-border pt-5" onSubmit={(event) => void handleAccept(event)}>
              <PaymentMethods value={paymentMethod} disabled={accepting} onChange={(method) => {
                setPaymentMethod(method); setAcceptError(null); setOfferPix(false);
              }} />

              <Input
                label={paymentMethod === "PIX" ? "E-mail para recibo (opcional)" : "E-mail do pagador"}
                name="customerEmail"
                type="email"
                required={paymentMethod !== "PIX"}
                value={customerEmail}
                onChange={(event) => {
                  setCustomerEmail(event.target.value);
                  setAcceptError(null);
                }}
                autoComplete="email"
                placeholder="voce@email.com"
                hint="Usado apenas para enviar o comprovante do sinal."
              />
              <Input name="proposalPayerName" label="Nome do pagador" required maxLength={120} autoComplete="name"
                value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
              {paymentMethod !== "PIX" &&
                <PhoneInput name="proposalPayerPhone" label="Telefone com DDD" required value={phone} onValueChange={setPhone} />
              }
              <Input name="proposalPayerDocument" label="CPF ou CNPJ do pagador" required inputMode="numeric" maxLength={18}
                value={cpfCnpj} onChange={(event) => setCpfCnpj(formatDocument(event.target.value))} />
              {paymentMethod === "CREDIT_CARD" && <CardFields amountCents={proposal.depositCents} disabled={accepting} quoteVersion={quoteVersion} />}

              {acceptError ? (
                <Alert tone="error">
                  <p>{acceptError}</p>
                </Alert>
              ) : null}
              {offerPix && <Button variant="secondary" onClick={() => {
                setPaymentMethod("PIX"); setOfferPix(false); setAcceptError(null);
              }}>Pagar com Pix</Button>}

              <Button
                size="lg"
                fullWidth
                loading={accepting}
                disabled={counterSending || declining}
                type="submit"
              >
                {accepting
                  ? "Registrando aceite..."
                  : paymentMethod === "CREDIT_CARD" ? "Aceitar e pagar com cartão" : `Aceitar e pagar ${formatCurrency(proposal.depositCents)}`}
              </Button>
              <p className="font-body text-body-sm text-on-surface-muted">
                Ao aceitar, você concorda com os termos desta proposta e
                autoriza a emissão da cobrança do sinal.
              </p>
            </form>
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
