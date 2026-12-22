"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { cartCheckoutInputSchema, cartCheckoutOutputSchema, cartOrderOutputSchema, type CartOrderOutput } from "@/application/dtos/cart";
import { downloadTokenSchema } from "@/application/dtos/common";
import { requestOriginalDownloadOutputSchema } from "@/application/dtos/galleries";
import { estimateAlbum, type CartAlbum } from "@/application/use-cases/billing/estimate-cart-album";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { Input } from "../ui/input";
import { PhoneInput } from "../ui/phone-input";
import { CartSummary, CartTotals, CartTrust, sumCartTotals } from "./cart-summary";

const SAVED_ORDERS = "mo-album-orders";
const savedOrdersSchema = z.array(downloadTokenSchema);
const POLL_INTERVAL_MS = 5_000;
const MAX_STATUS_ERRORS = 3;
const responseError = z.object({ message: z.string(), error: z.string().optional() });

function storeOrders(orders: string[]) {
  try {
    localStorage.setItem(SAVED_ORDERS, JSON.stringify(orders));
  } catch {
    // O comprovante continua disponível enquanto esta página estiver aberta.
  }
}

function createDownloadToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0")).join("");
}

async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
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
  onStatus: (status: CartOrderOutput) => void;
  emailAvailable: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [orders, setOrders] = useState<string[]>([]);
  const [token, setToken] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CartOrderOutput | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"PIX" | "CREDIT_CARD">("PIX");
  const [phone, setPhone] = useState("");
  const [cpfCnpj, setCpfCnpj] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const [download, setDownload] = useState<{ token: string; photoId: string; url: string } | null>(null);
  const attempt = useRef<{ downloadToken: string; request: string; uncertain: boolean } | null>(null);
  const statusRequest = useRef(0);
  const manualRequest = useRef(false);
  const statusCallback = useEffectEvent(onStatus);
  const openFromEmail = useEffectEvent(onOpen);
  const [polling, setPolling] = useState(false);
  const [viewSavedOrder, setViewSavedOrder] = useState(false);
  const firstStatusLookup = useEffectEvent(() => receipt === null);
  const activeOrderToken = useEffectEvent(() => token);

  useEffect(() => {
    function restore() {
      let stored: string[] = [];
      try {
        stored = savedOrdersSchema.catch([]).parse(JSON.parse(localStorage.getItem(SAVED_ORDERS) ?? "[]"));
      } catch { /* Armazenamento indisponível. */ }
      const emailed = downloadTokenSchema.safeParse(new URLSearchParams(location.hash.slice(1)).get("pedido"));
      if (emailed.success) {
        stored = [emailed.data, ...stored.filter((entry) => entry !== emailed.data)];
        storeOrders(stored);
        history.replaceState(history.state, "", location.pathname + location.search);
        if (emailed.data !== activeOrderToken()) {
          statusRequest.current += 1;
          setToken(emailed.data);
          setReceipt(null);
          setPolling(true);
          setDownload(null);
          setFeedback(null);
        }
        setViewSavedOrder(true);
        openFromEmail();
      }
      setOrders(stored);
    }
    const restoreTimer = setTimeout(restore, 0);
    window.addEventListener("hashchange", restore);
    return () => {
      clearTimeout(restoreTimer);
      window.removeEventListener("hashchange", restore);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, [open]);

  useEffect(() => {
    if (receipt) statusCallback(receipt);
  }, [receipt]);

  const refresh = useCallback(async (orderToken: string, manual = false, resend = false) => {
    const request = ++statusRequest.current;
    try {
      const { response, payload } = await post(`/api/store/cart/${resend ? "resend" : "status"}`, { downloadToken: orderToken });
      if (!response.ok) throw new Error(responseError.safeParse(payload).data?.message ?? "Não foi possível recuperar o pedido.");
      const current = cartOrderOutputSchema.parse(payload);
      if (request !== statusRequest.current) return;
      setReceipt(current);
      if (resend) setFeedback({ message: "Link reenviado para o e-mail do pedido.", error: false });
      return current.status;
    } catch (error) {
      if (manual && request === statusRequest.current) {
        setFeedback({ message: error instanceof Error ? error.message : "Não foi possível atualizar o pedido.", error: true });
      }
    }
  }, []);

  const pending = receipt === null || receipt.status === "PENDING";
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
      const status = await refresh(token, errors === 0 && firstStatusLookup());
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
  }, [token, pending, polling, refresh]);

  function rememberOrder(orderToken: string) {
    const updated = [orderToken, ...orders.filter((entry) => entry !== orderToken)];
    storeOrders(updated);
    setOrders(updated);
    return updated;
  }

  function selectOrder(orderToken: string | null) {
    statusRequest.current += 1;
    setToken(orderToken);
    setReceipt(null);
    setDownload(null);
    setFeedback(null);
    setPolling(!!orderToken);
    setViewSavedOrder(!!orderToken);
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const details = {
      groups: groups.map((group) => ({
        kind: group.kind, albumId: group.albumId, photoIds: group.items.map(({ photoId }) => photoId),
        expectedPrice: estimateAlbum(group),
        ...(group.kind === "PRIVATE_EXTRA" ? { pin: group.pin } : {}),
      })),
      paymentMethod, phone, cpfCnpj,
      ...(clientEmail.trim() ? { clientEmail: clientEmail.trim() } : {}),
    };
    const request = JSON.stringify(details);
    if (attempt.current?.uncertain && attempt.current.request !== request) {
      setFeedback({ message: "A cobrança anterior está sendo conciliada. Restaure os dados e a seleção anteriores para tentar de novo.", error: true });
      return;
    }
    const candidate = attempt.current?.request === request ? attempt.current.downloadToken : createDownloadToken();
    const parsed = cartCheckoutInputSchema.safeParse({ ...details, downloadToken: candidate });
    if (!parsed.success) {
      setFeedback({ message: "Confira o telefone com DDD, CPF/CNPJ, e-mail e a seleção de mídias.", error: true });
      return;
    }
    attempt.current = { downloadToken: candidate, request, uncertain: true };
    const updatedOrders = rememberOrder(candidate);
    setBusy(true);
    setFeedback(null);
    try {
      const { response, payload } = await post("/api/store/cart", { ...details, downloadToken: candidate });
      if (!response.ok) {
        const error = responseError.safeParse(payload).data;
        if (error?.error === "PAYMENT_CHARGE_NOT_CREATED" ||
          (response.status < 500 && error?.error !== "CHECKOUT_PENDING")) attempt.current.uncertain = false;
        throw new Error(error?.message ?? "Não foi possível concluir o pedido.");
      }
      const result = cartCheckoutOutputSchema.parse(payload);
      selectOrder(candidate);
      setReceipt({ ...result, status: "PENDING", canResend: false });
      attempt.current = null;
      setCpfCnpj("");
      onPurchase(groups);
    } catch (error) {
      if (!attempt.current?.uncertain) {
        const remaining = updatedOrders.filter((entry) => entry !== candidate);
        storeOrders(remaining);
        setOrders(remaining);
      }
      setFeedback({
        message: attempt.current?.uncertain
          ? "Não foi possível confirmar a cobrança. Tente novamente com a mesma seleção e os mesmos dados."
          : error instanceof Error ? error.message : "Não foi possível concluir o pedido.",
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  async function prepareDownload(albumId: string, photoId: string) {
    if (!token) return;
    setFeedback(null);
    try {
      const { response, payload } = await post("/api/galleries/download", { galleryId: albumId, photoId, downloadToken: token });
      if (!response.ok) throw new Error(responseError.safeParse(payload).data?.message ?? "Download indisponível.");
      setDownload({ token, photoId, url: requestOriginalDownloadOutputSchema.parse(payload).url });
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : "Download indisponível.", error: true });
    }
  }

  async function refreshManually(resend = false) {
    if (!token) return;
    setFeedback(null);
    setBusy(true);
    manualRequest.current = true;
    try {
      const status = await refresh(token, true, resend);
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
        {orders.length > 0 ? (
          <label className="flex flex-col gap-1 text-body-sm">
            Pedidos salvos neste navegador
            <select className="min-h-11 rounded-sm border border-border bg-surface px-3" value={showReceipt ? token ?? "" : ""}
              disabled={busy} onChange={(event) => {
                const selection = event.target.value;
                if (!selection) setViewSavedOrder(false);
                else if (selection === token) setViewSavedOrder(true);
                else selectOrder(selection);
              }}>
              <option value="">{groups.length ? "Seleção atual" : "Selecione um pedido"}</option>
              {orders.map((entry, index) => (
                <option key={entry} value={entry}>{index === 0 ? "Pedido mais recente" : `Pedido anterior ${index}`}</option>
              ))}
            </select>
          </label>
        ) : null}
        {showReceipt ? receipt ? <section className="flex flex-col gap-3" aria-label="Resumo do pedido">
          <p className="font-semibold" role="status">
            {receipt.status === "PAID" ? "Pagamento confirmado. Downloads liberados."
              : receipt.status === "PENDING" ? "Aguardando confirmação automática do pagamento."
              : "O pedido está indisponível para download."}
          </p>
          {receipt.groups.map((group) => <div className="space-y-2" key={group.albumId}>
            <h3 className="font-semibold">{group.title}</h3>
            <p className="text-body-sm">{group.photoCount} foto(s) · {group.videoCount} vídeo(s)</p>
            {"totalCents" in group && <CartTotals {...group} />}
            {group.publicPhotos.map((photo) => (
              <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm" key={photo.photoId}>
                <span>{photo.fileName}</span>
                {receipt.status === "PAID" ? download?.token === token && download?.photoId === photo.photoId
                  ? <ButtonLink href={download.url} target="_blank" rel="noopener noreferrer" size="sm">Baixar original</ButtonLink>
                  : <Button variant="secondary" size="sm" onClick={() => void prepareDownload(group.albumId, photo.photoId)}>Solicitar original</Button>
                  : null}
              </div>
            ))}
            {receipt.status === "PAID" && group.kind === "PRIVATE_EXTRA" ? (
              <ButtonLink href={`/galeria/${encodeURIComponent(group.albumId)}`} variant="secondary" size="sm">Acessar com PIN para baixar</ButtonLink>
            ) : null}
          </div>)}
          {!receipt.deliveryOnly && <CartTotals {...sumCartTotals(receipt.groups)} />}
          {!receipt.deliveryOnly && receipt.status === "PENDING" && receipt.checkoutUrl ? (
            <ButtonLink href={receipt.checkoutUrl} target="_blank" rel="noopener noreferrer">Ir para o pagamento</ButtonLink>
          ) : null}
          {receipt.canResend ? (
            <Button variant="secondary" disabled={busy} onClick={() => void refreshManually(true)}>Reenviar link por e-mail</Button>
          ) : null}
        </section> : <p role="status">{polling ? "Recuperando o pedido…" : "Não foi possível recuperar o pedido."}</p> : groups.length ? (
          <form className="flex flex-col gap-4" onSubmit={(event) => void checkout(event)}>
            <CartSummary groups={groups} removeAlbum={removeAlbum} />
            <fieldset className="flex gap-4 text-body-sm">
              <legend className="font-semibold">Forma de pagamento</legend>
              {(["PIX", "CREDIT_CARD"] as const).map((method) => (
                <label className="flex min-h-11 items-center gap-2" key={method}>
                  <input type="radio" name="cartPayment" checked={paymentMethod === method} onChange={() => setPaymentMethod(method)} />
                  {method === "PIX" ? "Pix" : "Cartão"}
                </label>
              ))}
            </fieldset>
            <PhoneInput name="payerPhone" label="Telefone com DDD" value={phone} onValueChange={setPhone} />
            <Input name="payerDocument" label="CPF ou CNPJ do pagador" inputMode="numeric" maxLength={14}
              value={cpfCnpj} onChange={(event) => setCpfCnpj(event.target.value.replace(/\D/g, ""))} />
            {emailAvailable ? <Input name="cartEmail" label="E-mail para recuperar o pedido (opcional)" type="email"
              autoComplete="email" value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} /> : null}
            <Button type="submit" loading={busy}>Gerar cobrança no Asaas</Button>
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
