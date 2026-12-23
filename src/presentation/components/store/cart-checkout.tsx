"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { cartCheckoutInputSchema, cartCheckoutOutputSchema, cartOrderOutputSchema, type CartOrderOutput } from "@/application/dtos/cart";
import type { CheckoutMethod } from "@/application/dtos/checkout-payment";
import { estimateAlbum, type CartAlbum } from "@/application/use-cases/billing/estimate-cart-album";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { PhoneInput } from "../ui/phone-input";
import { consumeEmailedOrder, recoverLegacyOrders, restoreTrackedOrder, trackOrder } from "./cart-order-recovery";
import { CartSummary, CartTotals, CartTrust, formatCartCurrency, sumCartTotals } from "./cart-summary";
import { OrderDownloads } from "./order-downloads";
import { CardFields, clearCardFields, digits, formatDocument, PaymentMethods, readCardFields } from "../payments/checkout-payment-fields";
import { PaymentInstructions } from "../payments/payment-instructions";

const POLL_INTERVAL_MS = 5_000;
const MAX_STATUS_ERRORS = 3;
const responseError = z.object({ message: z.string(), error: z.string().optional() });

function createDownloadToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0")).join("");
}

async function post(path: string, body: unknown, timeoutMs = 20_000) {
  const response = await fetch(path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload: unknown = await response.json().catch(() => null);
  return { response, payload };
}

/** Um checkout para a vitrine e para o álbum privado, com recuperação pelo comprovante opaco. */
export function CartCheckout({
  groups, open, onClose, onOpen, removeAlbum, onPurchase, onStatus, emailAvailable,
}: {
  groups: readonly CartAlbum[];
  open: boolean;
  onClose: () => void;
  onOpen: () => void;
  removeAlbum: (albumId: string) => void;
  onPurchase: (purchased: readonly CartAlbum[]) => void;
  onStatus?: (status: CartOrderOutput) => void;
  emailAvailable: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [trackedOrder, setTrackedOrder] = useState<string | null>(null);
  const [legacyOrders, setLegacyOrders] = useState<string[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CartOrderOutput | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<CheckoutMethod>("PIX");
  const [phone, setPhone] = useState("");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [offerPix, setOfferPix] = useState(false);
  const [quoteVersion, setQuoteVersion] = useState(0);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const [checkoutPins, setCheckoutPins] = useState<ReadonlyMap<string, string>>(new Map());
  const autoDownloads = useRef(new Set<string>());
  const attempt = useRef<{ downloadToken: string; request: string; uncertain: boolean } | null>(null);
  const statusRequest = useRef(0);
  const manualRequest = useRef(false);
  const statusCallback = useEffectEvent((status: CartOrderOutput) => onStatus?.(status));
  const openFromEmail = useEffectEvent(onOpen);
  const [polling, setPolling] = useState(false);
  const [viewSavedOrder, setViewSavedOrder] = useState(false);
  const firstStatusLookup = useEffectEvent(() => receipt === null);
  const activeOrderToken = useEffectEvent(() => token);

  useEffect(() => {
    function restore() {
      const emailed = consumeEmailedOrder();
      if (emailed) {
        if (emailed !== activeOrderToken()) {
          statusRequest.current += 1;
          setToken(emailed);
          setReceipt(null);
          setPolling(true);
          setCheckoutPins(new Map());
          setFeedback(null);
        }
        setViewSavedOrder(true);
        openFromEmail();
      }
    }
    const restoreTimer = setTimeout(() => {
      setTrackedOrder(restoreTrackedOrder());
      restore();
    }, 0);
    window.addEventListener("hashchange", restore);
    return () => {
      clearTimeout(restoreTimer);
      window.removeEventListener("hashchange", restore);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    const timer = setTimeout(() => {
      const recovered = recoverLegacyOrders();
      if (recovered.length) setLegacyOrders(recovered);
    }, 0);
    return () => {
      clearTimeout(timer);
      dialog.close();
    };
  }, [open]);

  useEffect(() => {
    if (receipt) statusCallback(receipt);
  }, [receipt]);

  useEffect(() => {
    if (receipt && receipt.status !== "PENDING" && token === trackedOrder) trackOrder(null);
  }, [receipt, token, trackedOrder]);

  const refresh = useCallback(async (orderToken: string, manual = false, resend = false, includePayment = false) => {
    const request = ++statusRequest.current;
    try {
      const { response, payload } = await post(`/api/store/cart/${resend ? "resend" : "status"}`, {
        downloadToken: orderToken, ...(includePayment ? { includePayment } : {}),
      });
      if (!response.ok) throw new Error(responseError.safeParse(payload).data?.message ?? "Não foi possível recuperar o pedido.");
      const current = cartOrderOutputSchema.parse(payload);
      if (request !== statusRequest.current) return;
      setReceipt((previous) => current.status === "PENDING" && !current.deliveryOnly &&
        previous?.orderId === current.orderId && !previous.deliveryOnly
        ? { ...current, payment: current.payment ?? previous.payment } : current);
      if (resend) setFeedback({ message: "Link reenviado para o e-mail do pedido.", error: false });
      return current.status;
    } catch (error) {
      if (manual && request === statusRequest.current) {
        setFeedback({ message: error instanceof Error ? error.message : "Não foi possível atualizar o pedido.", error: true });
      }
    }
  }, []);

  const pending = receipt === null || receipt.status === "PENDING";
  const hasPayment = Boolean(receipt && !receipt.deliveryOnly && receipt.payment);
  useEffect(() => {
    if (!token || !pending || !polling) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let errors = 0;
    async function poll() {
      if (!token) return;
      if (document.hidden || manualRequest.current) {
        timer = setTimeout(poll, POLL_INTERVAL_MS);
        return;
      }
      const status = await refresh(token, errors === 0 && firstStatusLookup(), false, !hasPayment);
      if (!active) return;
      errors = status ? 0 : errors + 1;
      if (errors < MAX_STATUS_ERRORS && (!status || status === "PENDING")) timer = setTimeout(poll, POLL_INTERVAL_MS);
      else setPolling(false);
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [token, pending, polling, refresh, hasPayment]);

  function selectOrder(orderToken: string) {
    statusRequest.current += 1;
    setToken(orderToken);
    setReceipt(null);
    setCheckoutPins(new Map());
    setFeedback(null);
    setPolling(true);
    setViewSavedOrder(true);
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || submitting.current) return;
    const form = event.currentTarget;
    const uncertainBeforeSubmit = attempt.current?.uncertain;
    const card = paymentMethod === "CREDIT_CARD" ? readCardFields(form) : undefined;
    if (card && card.installments > 1 && !card.installmentTotalCents) {
      setFeedback({ message: "Confira o total do parcelamento antes de pagar.", error: true });
      return;
    }
    const details = {
      groups: groups.map((group) => ({
        kind: group.kind, albumId: group.albumId, photoIds: group.items.map(({ photoId }) => photoId),
        expectedPrice: estimateAlbum(group),
        ...(group.kind === "PRIVATE_EXTRA" ? { pin: group.pin } : {}),
      })),
      paymentMethod, phone, cpfCnpj: digits(cpfCnpj), clientName: clientName.trim(), clientEmail: clientEmail.trim(),
    };
    const request = JSON.stringify([details, card?.installments, card?.installmentTotalCents]);
    if (attempt.current?.uncertain && attempt.current.request !== request) {
      setFeedback({ message: "A cobrança anterior está sendo conciliada. Restaure os dados e a seleção anteriores para tentar de novo.", error: true });
      return;
    }
    const candidate = attempt.current?.request === request ? attempt.current.downloadToken : createDownloadToken();
    const parsed = cartCheckoutInputSchema.safeParse({ ...details, card, downloadToken: candidate });
    if (!parsed.success) {
      setFeedback({ message: card ? "Confira os dados do pagador, do cartão e das mídias." :
        "Confira o nome completo, e-mail, telefone com DDD, CPF/CNPJ e a seleção de mídias.", error: true });
      return;
    }
    attempt.current = { downloadToken: candidate, request, uncertain: true };
    trackOrder(candidate);
    setTrackedOrder(candidate);
    setBusy(true);
    submitting.current = true;
    setOfferPix(false);
    setFeedback(null);
    try {
      const pendingResponse = post("/api/store/cart", parsed.data, card ? 115_000 : undefined);
      if (card) clearCardFields(form);
      const { response, payload } = await pendingResponse;
      if (!response.ok) {
        const error = responseError.safeParse(payload).data;
        if (error?.error === "PAYMENT_CHARGE_NOT_CREATED" || error?.error === "CARD_DECLINED" ||
          (!uncertainBeforeSubmit && response.status < 500 && error?.error !== "CHECKOUT_PENDING")) {
          attempt.current.uncertain = false;
        }
        setOfferPix(error?.error === "CARD_DECLINED" || error?.error === "CARD_UNAVAILABLE");
        if (error?.error === "INSTALLMENT_QUOTE_CHANGED") setQuoteVersion((value) => value + 1);
        throw new Error(error?.message ?? "Não foi possível concluir o pedido.");
      }
      const result = cartCheckoutOutputSchema.parse(payload);
      selectOrder(candidate);
      setCheckoutPins(new Map(groups.flatMap((group) => group.kind === "PRIVATE_EXTRA" ? [[group.albumId, group.pin]] : [])));
      setReceipt({ ...result, status: "PENDING", canResend: false });
      attempt.current = null;
      setCpfCnpj("");
      onPurchase(groups);
    } catch (error) {
      if (!attempt.current?.uncertain) {
        trackOrder(null);
        setTrackedOrder(null);
      }
      setFeedback({
        message: attempt.current?.uncertain
          ? "Não foi possível confirmar a cobrança. Tente novamente com a mesma seleção e os mesmos dados."
          : error instanceof Error ? error.message : "Não foi possível concluir o pedido.",
        error: true,
      });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function refreshManually(resend = false) {
    if (!token) return;
    setFeedback(null);
    setBusy(true);
    manualRequest.current = true;
    try {
      const status = await refresh(token, true, resend, !resend && !hasPayment);
      if (status === "PENDING" && !polling) setPolling(true);
    } finally {
      manualRequest.current = false;
      setBusy(false);
    }
  }

  function closeCart() {
    setViewSavedOrder(false);
    onClose();
  }

  const showReceipt = !!token && (viewSavedOrder || groups.length === 0);

  return (
    <dialog ref={dialogRef} aria-labelledby="cart-title"
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-auto rounded-sm border border-border bg-surface p-5 text-on-surface backdrop:bg-on-surface/60 md:p-6"
      onCancel={(event) => { event.preventDefault(); closeCart(); }}>
      {open ? <div className="flex flex-col gap-4">
        <header className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <h2 id="cart-title" className="font-headline text-headline-md">Seu carrinho</h2>
          <Button variant="ghost" size="sm" onClick={closeCart} aria-label="Fechar carrinho">Fechar</Button>
        </header>
        <CartTrust emailAvailable={emailAvailable} />
        {legacyOrders.length > 0 && (
          <label className="flex flex-col gap-2 text-body-sm">
            Pedidos anteriores
            <select className="min-h-11 rounded-sm border border-border bg-surface px-3"
              value={showReceipt && token && legacyOrders.includes(token) ? legacyOrders.indexOf(token) : ""}
              disabled={busy}
              onChange={(event) => {
                const selected = legacyOrders[Number(event.target.value)];
                if (selected) {
                  if (selected === token) setViewSavedOrder(true);
                  else selectOrder(selected);
                }
              }}>
              <option value="" disabled>Selecione um pedido</option>
              {legacyOrders.map((orderToken, index) => (
                <option key={orderToken} value={index}>Pedido anterior {index + 1}</option>
              ))}
            </select>
          </label>
        )}
        {!showReceipt && (trackedOrder || token) && (
          <Button variant="secondary" disabled={busy} onClick={() => {
            if (trackedOrder && trackedOrder !== token) selectOrder(trackedOrder);
            else setViewSavedOrder(true);
          }}>Acompanhar pedido recente</Button>
        )}
        {showReceipt && groups.length > 0 && (
          <Button variant="ghost" onClick={() => setViewSavedOrder(false)}>Voltar à seleção atual</Button>
        )}
        {showReceipt ? receipt ? <section className="flex flex-col gap-3" aria-label="Resumo do pedido">
          <p className="font-semibold" role="status">
            {receipt.status === "PAID" ? "Pagamento confirmado. Downloads liberados."
              : receipt.status === "PENDING" ? "Aguardando confirmação automática do pagamento."
              : "O pedido está indisponível para download."}
          </p>
          {receipt.status === "PAID" && token ? (
            <OrderDownloads key={token} groups={receipt.groups} token={token} initialPins={checkoutPins} autoDownload={() => {
              if (autoDownloads.current.has(token)) return false;
              autoDownloads.current.add(token);
              return true;
            }} />
          ) : receipt.groups.map((group) => <div className="space-y-2" key={group.albumId}>
            <h3 className="font-semibold">{group.title}</h3>
            <p className="text-body-sm">{group.photoCount} foto(s) · {group.videoCount} vídeo(s)</p>
            {receipt.groups.length > 1 && "totalCents" in group && <CartTotals {...group} />}
          </div>)}
          {!receipt.deliveryOnly && <CartTotals {...sumCartTotals(receipt.groups)} />}
          {!receipt.deliveryOnly && Boolean(receipt.installmentFeeCents) && <p className="text-body-sm">
            Taxa de parcelamento: {formatCartCurrency(receipt.installmentFeeCents ?? 0)}.{" "}
            <strong>Total no cartão: {formatCartCurrency(sumCartTotals(receipt.groups).totalCents + (receipt.installmentFeeCents ?? 0))}</strong>.
          </p>}
          {!receipt.deliveryOnly && receipt.status === "PENDING" && receipt.payment ? (
            <PaymentInstructions payment={receipt.payment} />
          ) : null}
          {receipt.canResend ? (
            <Button variant="secondary" disabled={busy} onClick={() => void refreshManually(true)}>Reenviar link por e-mail</Button>
          ) : null}
        </section> : <p role="status">{polling ? "Recuperando o pedido…" : "Não foi possível recuperar o pedido."}</p> : groups.length ? (
          <form className="flex flex-col gap-4" onSubmit={(event) => void checkout(event)}>
            <CartSummary groups={groups} removeAlbum={removeAlbum} />
            <PaymentMethods value={paymentMethod} onChange={(method) => { setPaymentMethod(method); setOfferPix(false); }} disabled={busy} />
            <Input name="cartName" label="Nome completo" required autoComplete="name" minLength={2} maxLength={120}
              value={clientName} onChange={(event) => setClientName(event.target.value)} />
            <Input name="cartEmail" label="E-mail" type="email" required autoComplete="email" maxLength={254}
              value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} />
            <PhoneInput name="payerPhone" label="Telefone com DDD" value={phone} onValueChange={setPhone} />
            <Input name="payerDocument" label="CPF ou CNPJ do pagador" required inputMode="numeric" maxLength={18}
              value={cpfCnpj} onChange={(event) => setCpfCnpj(formatDocument(event.target.value))} />
            {paymentMethod === "CREDIT_CARD" && <CardFields amountCents={sumCartTotals(groups.map(estimateAlbum)).totalCents} disabled={busy} quoteVersion={quoteVersion} />}
            {offerPix && <Button variant="secondary" onClick={() => {
              setPaymentMethod("PIX");
              setOfferPix(false);
              setFeedback(null);
            }}>Pagar com Pix</Button>}
            <Button type="submit" loading={busy}>Confirmar pagamento</Button>
          </form>
        ) : <p className="text-body-sm text-on-surface-muted">Adicione fotos de um álbum para montar seu pedido.</p>}
        {showReceipt && pending ? (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void refreshManually()}>Atualizar status</Button>
        ) : null}
        {feedback ? <Alert tone={feedback.error ? "error" : "info"}>{feedback.message}</Alert> : null}
      </div> : null}
    </dialog>
  );
}
