"use client";

import {
  faArrowsRotate,
  faCommentDots,
  faCopy,
  faEnvelope,
  faLink,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { useEffect, useId, useRef, useState } from "react";
import { z } from "zod";
import type { StatementEntry } from "@/application/dtos/admin";
import { requestOriginalDownloadOutputSchema } from "@/application/dtos/galleries";
import type { AdminOrderDetails } from "@/application/use-cases/admin/admin-order-details.use-case";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { formatPhoneBr } from "@/domain/value-objects/phone";
import { saveOriginal } from "../../gallery/save-original";
import { Alert } from "../../ui/alert";
import { Button, ButtonLink } from "../../ui/button";
import { AdminHttpError, assertAdminResponse } from "@/presentation/http/admin-client";
import { AdminIcon } from "../shell/admin-icon";
import { buildProposalWhatsAppUrl as buildWhatsAppUrl } from "../crm/proposal-sharing";
import { ORIGIN_LABELS } from "./dashboard-chart-data";
import { FinancialBadge } from "./financial-badge";
import { OrderStatusDialog } from "./order-status-dialog";
import { DISPUTE_STYLE, METHOD_LABELS, ORDER_STATUS_LABELS, ORIGIN_STYLES, STATUS_STYLES, TRANSACTION_STATUS_LABELS, statementCurrency } from "./statement-format";

const ENDPOINT = "/api/admin/orders/details";
const deliveryResponse = z.object({ path: z.string().regex(/^\/entrega#pedido=[a-f0-9]{64}$/) });
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

function formatDate(value: string): string {
  return dateTime.format(new Date(value));
}

function formatAmount(cents: number | null): string {
  return cents === null ? "Não registrado" : statementCurrency.format(cents / 100);
}

/** Exibe a compra da linha selecionada e delega as ações às rotas administrativas. */
export function OrderDetailsDialog({ entry, onClose, onSaved }: {
  entry: StatementEntry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [details, setDetails] = useState<AdminOrderDetails | null>(null);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [deliveryLink, setDeliveryLink] = useState("");
  const [revision, setRevision] = useState(0);
  const { orderId, id: transactionId } = entry;

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    closeButton.current?.focus();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ orderId, transactionId });
    const fallback = "Não foi possível carregar os detalhes do pedido.";
    void fetch(`${ENDPOINT}?${params}`, { cache: "no-store", signal: controller.signal })
      .then((response) => assertAdminResponse(response, fallback))
      .then(async (response) => (await response.json()) as AdminOrderDetails)
      .then((data) => {
        if (!controller.signal.aborted) setDetails(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(fallback);
      });
    return () => controller.abort();
  }, [orderId, transactionId, revision]);

  async function copyId() {
    try {
      await navigator.clipboard.writeText(orderId);
      setFeedback({ message: "ID copiado." });
    } catch {
      setFeedback({ message: "Não foi possível copiar o ID.", error: true });
    }
  }

  async function requestDelivery(action: "email" | "share") {
    const fallback = action === "share" ? "Não foi possível gerar o link de entrega." : "Não foi possível reenviar o e-mail de entrega.";
    setSending(true);
    setFeedback(null);
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, transactionId, action }),
      });
      await assertAdminResponse(response, fallback);
      if (action === "share") {
        const { path } = deliveryResponse.parse(await response.json());
        setDeliveryLink(new URL(path, location.origin).href);
      } else setFeedback({ message: "E-mail de entrega reenviado." });
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : fallback, error: true });
    } finally {
      setSending(false);
    }
  }

  async function copyDelivery() {
    try {
      await navigator.clipboard.writeText(deliveryLink);
      setFeedback({ message: "Link de entrega copiado." });
    } catch {
      setFeedback({ message: "Não foi possível copiar o link de entrega.", error: true });
    }
  }

  return (
    <>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          onClose();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-sm border border-border bg-surface p-0 text-on-surface backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-gutter-md wrap-anywhere p-gutter-lg font-body text-body-md">
          <header className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="font-headline text-headline-md">Detalhes do pedido</h2>
            <Button ref={closeButton} variant="secondary" className="min-h-11" onClick={onClose}>
              <AdminIcon icon={faXmark} className="shrink-0" />
              Fechar
            </Button>
          </header>
          {details ? <OrderDetailsContent details={details} /> : loadError ? (
            <Alert tone="error">{loadError}</Alert>
          ) : <p role="status">Carregando detalhes do pedido…</p>}
          <div className="flex flex-wrap gap-gutter-sm border-t border-border pt-gutter-md">
            <Button variant="secondary" className="min-h-11" onClick={() => void copyId()}>
              <AdminIcon icon={faCopy} className="shrink-0" />
              Copiar ID
            </Button>
            {details?.canOverrideStatus && (
              <Button variant="secondary" className="min-h-11" onClick={() => setEditing(true)}>
                <AdminIcon icon={faArrowsRotate} className="shrink-0" />
                Alterar status
              </Button>
            )}
            {details?.canResendDelivery && (
              <Button variant="secondary" className="min-h-11" disabled={sending} onClick={() => void requestDelivery("email")}>
                <AdminIcon icon={faEnvelope} className="shrink-0" />
                Reenviar e-mail de entrega
              </Button>
            )}
            {details?.canShareDelivery && (deliveryLink ? (
              <>
                <Button variant="secondary" className="min-h-11" onClick={() => void copyDelivery()}>
                  <AdminIcon icon={faCopy} className="shrink-0" />
                  Copiar link de entrega
                </Button>
                {details.buyerPhone && <ButtonLink variant="secondary" className="min-h-11" target="_blank" rel="noopener noreferrer"
                  href={buildWhatsAppUrl(details.buyerPhone, `Suas mídias da Mariana Olivas Fotografias estão prontas. Acesse o link de entrega em até sete dias: ${deliveryLink}`)}>
                  <AdminIcon icon={faCommentDots} className="shrink-0" />
                  Enviar pelo WhatsApp
                </ButtonLink>}
              </>
            ) : (
              <Button variant="secondary" className="min-h-11" disabled={sending} onClick={() => void requestDelivery("share")}>
                <AdminIcon icon={faLink} className="shrink-0" />
                Gerar link de entrega
              </Button>
            ))}
          </div>
          {feedback && (feedback.error ? <Alert tone="error">{feedback.message}</Alert> : <p role="status">{feedback.message}</p>)}
        </div>
      </dialog>
      {editing && <OrderStatusDialog
        entry={entry}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          setDetails(null);
          setDeliveryLink("");
          setLoadError("");
          setRevision((current) => current + 1);
          setFeedback({ message: "Status atualizado." });
          closeButton.current?.focus();
          onSaved();
        }}
      />}
    </>
  );
}

/** Apresenta os valores e os eventos persistidos para o pedido. */
function OrderDetailsContent({ details }: { details: AdminOrderDetails }) {
  const audit = details.statusOverride;
  const photos = details.media.filter((item) => item.mediaType === GalleryMediaType.PHOTO);
  const otherMedia = details.media.filter((item) => item.mediaType !== GalleryMediaType.PHOTO);
  const archiveRequest = useRef<AbortController | null>(null);
  const [archiveFeedback, setArchiveFeedback] = useState<{ message: string; status: "checking" | "started" | "error" }>();
  useEffect(() => () => archiveRequest.current?.abort(), []);

  async function downloadArchive() {
    if (archiveRequest.current) return;
    const controller = new AbortController();
    archiveRequest.current = controller;
    setArchiveFeedback({ message: "Verificando o tamanho do ZIP…", status: "checking" });
    const params = new URLSearchParams({ orderId: details.orderId, transactionId: details.transactionId });
    const url = `/api/admin/orders/archive?${params}`;
    const fallback = "Não foi possível preparar o ZIP. Baixe as fotos pelas miniaturas.";
    try {
      const response = await fetch(`${url}&check=1`, {
        cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
      });
      await assertAdminResponse(response, fallback);
      controller.signal.throwIfAborted();
      const link = document.createElement("a");
      link.href = url;
      link.download = "";
      link.click();
      // shortcut: the browser owns live progress and transfer errors; use a background archive job if in-app tracking is needed.
      setArchiveFeedback({ message: "Acompanhe o progresso nos downloads do navegador. Se o ZIP falhar, baixe pelas miniaturas.", status: "started" });
    } catch (error) {
      if (!controller.signal.aborted) {
        setArchiveFeedback({ message: error instanceof AdminHttpError ? error.message : fallback, status: "error" });
      }
    } finally {
      archiveRequest.current = null;
    }
  }

  return (
    <>
      <dl className="grid gap-x-gutter-md gap-y-2 tabular-nums sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold">ID do pedido</dt><dd>{details.orderId}</dd>
        <dt className="font-semibold">Data do pedido</dt><dd>{formatDate(details.createdAt)}</dd>
        <dt className="font-semibold">Origem</dt>
        <dd><FinancialBadge label={ORIGIN_LABELS[details.origin]} style={ORIGIN_STYLES[details.origin]} /></dd>
        <dt className="font-semibold">Método</dt><dd>{METHOD_LABELS[details.method]}</dd>
        <dt className="font-semibold">Status do pedido</dt>
        <dd className="flex flex-wrap gap-1">
          <FinancialBadge label={ORDER_STATUS_LABELS[details.orderStatus]} style={STATUS_STYLES[details.orderStatus]} />
          {details.disputedAt && <FinancialBadge label="Em disputa" style={DISPUTE_STYLE} />}
        </dd>
        <dt className="font-semibold">Status da cobrança</dt>
        <dd><FinancialBadge label={TRANSACTION_STATUS_LABELS[details.transactionStatus]} style={STATUS_STYLES[details.transactionStatus]} /></dd>
        <dt className="font-semibold">Valor bruto</dt><dd>{formatAmount(details.grossCents)}</dd>
        <dt className="font-semibold">Desconto</dt><dd>{formatAmount(details.discountCents)}</dd>
        <dt className="font-semibold">Valor líquido da compra</dt><dd>{formatAmount(details.netCents)}</dd>
        <dt className="font-semibold">E-mail do comprador</dt><dd>{details.buyerEmail ?? "Não registrado"}</dd>
        <dt className="font-semibold">WhatsApp do comprador</dt>
        <dd>{details.buyerPhone ? (
          <a className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
            href={buildWhatsAppUrl(details.buyerPhone, "Olá! Aqui é da Mariana Olivas Fotografias. Podemos ajudar com seu pedido?")}
            target="_blank" rel="noopener noreferrer">
            {formatPhoneBr(details.buyerPhone)}
          </a>
        ) : "Não registrado"}</dd>
        <dt className="font-semibold">Referência do gateway</dt><dd>{details.gatewayReference ?? "Não registrada"}</dd>
      </dl>
      <section className="border-t border-border pt-gutter-md">
        <h3 className="font-headline text-headline-sm">Itens do pedido</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 tabular-nums">
          {details.items.map((item) => (
            <li key={item.id}>{item.quantity} × {item.description} — {formatAmount(item.subtotalCents)}</li>
          ))}
        </ul>
        {photos.length > 0 && (
          <>
            <div className="mt-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
              <h4 className="font-semibold text-body-sm">
                Pré-visualização das imagens ({photos.length} {photos.length === 1 ? "foto" : "fotos"})
              </h4>
              {details.canShareDelivery && (
                <Button variant="secondary" size="sm" className="min-h-11" disabled={archiveFeedback?.status === "checking"}
                  onClick={() => void downloadArchive()}>
                  Baixar tudo (.zip)
                </Button>
              )}
            </div>
            {archiveFeedback?.status === "error" ? <Alert tone="error">{archiveFeedback.message}</Alert> : (
              <p role="status" className="text-body-sm text-on-surface-muted">{archiveFeedback?.message}</p>
            )}
            <ul className="mt-2 grid grid-cols-2 gap-gutter-sm min-[375px]:grid-cols-3 min-[480px]:grid-cols-4 sm:grid-cols-5">
              {photos.map(({ id, fileName, previewUrl }) => {
                const params = new URLSearchParams({ orderId: details.orderId, transactionId: details.transactionId, photoId: id });
                return <OrderPhoto key={id} fileName={fileName ?? id} previewUrl={previewUrl}
                  downloadUrl={details.canShareDelivery ? `${ENDPOINT}?${params}` : null} />;
              })}
            </ul>
          </>
        )}
        {otherMedia.length > 0 && (
          <ul aria-label="Mídias compradas" className="mt-2 list-disc space-y-1 pl-5 text-on-surface-muted">
            {otherMedia.map(({ id, fileName }) => <li key={id}>{fileName ?? id}</li>)}
          </ul>
        )}
      </section>
      <section className="border-t border-border pt-gutter-md">
        <h3 className="font-headline text-headline-sm">Histórico e auditoria</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Pedido criado em {formatDate(details.createdAt)}</li>
          {details.paidAt && <li>Pagamento registrado em {formatDate(details.paidAt)}</li>}
          {details.cancelledAt && <li>Cancelamento em {formatDate(details.cancelledAt)}</li>}
          {details.refunded && <li>Estorno: {details.refundedAt ? formatDate(details.refundedAt) : "data não registrada"}</li>}
          {details.disputedAt && <li>Disputa registrada em {formatDate(details.disputedAt)}</li>}
          {audit?.manualOverride && (
            <li>
              Alteração manual para {ORDER_STATUS_LABELS[audit.status]} em {formatDate(audit.updatedAt)} por {audit.updatedBy}.
              {" "}Cobrança: {audit.transactionId}. Motivo: {audit.reason}
            </li>
          )}
        </ul>
      </section>
    </>
  );
}

function OrderPhoto({ fileName, previewUrl, downloadUrl }: {
  fileName: string;
  previewUrl: string | null;
  downloadUrl: string | null;
}) {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // shortcut: reopening refreshes expired previews; refresh in place if long-lived drawers become common.
  const [failedPreview, setFailedPreview] = useState(false);
  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (!downloadUrl || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    const fallback = "Falha ao baixar. Tente novamente.";
    try {
      const response = await fetch(downloadUrl, {
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
      });
      await assertAdminResponse(response, fallback);
      const original = requestOriginalDownloadOutputSchema.parse(await response.json());
      await saveOriginal(original.url, original.fileName ?? fileName, controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(fallback);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <li className="min-w-0 text-body-sm">
      <button type="button" className="block w-full rounded-sm text-left enabled:cursor-pointer enabled:hover:bg-soft-highlight focus-visible:outline-2 focus-visible:outline-primary"
        disabled={busy || !downloadUrl} aria-label={`Baixar ${fileName}`}
        title={downloadUrl && !busy ? "Clique para baixar" : undefined} onClick={() => void download()}>
        {previewUrl && !failedPreview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedPreview(true)}
            className="aspect-[4/3] w-full rounded-sm border border-border object-cover" />
        ) : (
          <span className="grid aspect-[4/3] place-items-center rounded-sm border border-border bg-surface-subtle p-1 text-center">
            Sem prévia
          </span>
        )}
        <span className="block wrap-anywhere px-1 py-0.5">{fileName}</span>
      </button>
      <p role="status">{busy ? "Baixando…" : ""}</p>
      {error && <p role="alert" className="text-error">{error}</p>}
    </li>
  );
}
