"use client";

import { faArrowLeft, faCheck } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { StatementEntry } from "@/application/dtos/admin";
import { OrderStatus } from "@/domain/enums/order-status";
import { Alert } from "../../ui/alert";
import { Button } from "../../ui/button";
import { Textarea } from "../../ui/textarea";
import { assertAdminResponse } from "@/presentation/http/admin-client";
import { AdminIcon } from "../shell/admin-icon";

/** Confirma uma conciliação antes de enviar a alteração do pedido ao servidor. */
export function OrderStatusDialog({ entry, onClose, onSaved }: {
  entry: StatementEntry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fallback = "Não foi possível alterar o status do pedido.";

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !reason.trim()) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/admin/orders/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: entry.orderId,
          transactionId: entry.id,
          status: form.get("status"),
          reason,
        }),
      });
      await assertAdminResponse(response, fallback);
      dialog.current?.close();
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : fallback);
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClose={onClose}
      onCancel={(event) => { if (saving) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-sm border border-border bg-surface p-gutter-lg text-on-surface backdrop:bg-black/50"
    >
      <form onSubmit={confirm} className="flex flex-col gap-gutter-md">
        <h2 id={titleId} className="font-headline text-headline-md">Alterar status do pedido</h2>
        <p id={descriptionId} className="break-words font-body text-body-sm text-on-surface-muted">
          Pedido {entry.orderId}. O cancelamento só é registrado após confirmação do Asaas.
          As opções Pago e Reembolsado registram a conciliação no painel sem movimentar valores no Asaas.
        </p>
        <label className="flex flex-col gap-1.5 font-label text-label-md">
          Novo status
          <select
            name="status"
            required
            defaultValue=""
            disabled={saving}
            className="min-h-11 rounded-sm border border-border bg-background px-3 py-2"
          >
            <option value="" disabled>Selecione o status</option>
            <option value={OrderStatus.PAID}>Pago</option>
            <option value={OrderStatus.REFUNDED}>Reembolsado</option>
            <option value={OrderStatus.CANCELLED}>Cancelado</option>
          </select>
        </label>
        <Textarea
          id={`${titleId}-reason`}
          name="reason"
          label="Motivo ou referência do comprovante"
          hint="Informe apenas a referência, sem dados pessoais."
          required
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          disabled={saving}
        />
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-gutter-sm">
          <Button variant="secondary" className="min-h-11" disabled={saving} onClick={() => dialog.current?.close()}>
            <AdminIcon icon={faArrowLeft} className="shrink-0" />
            Voltar
          </Button>
          <Button type="submit" className="min-h-11" loading={saving} disabled={!reason.trim()}>
            {!saving && <AdminIcon icon={faCheck} className="shrink-0" />}
            Confirmar alteração
          </Button>
        </div>
      </form>
    </dialog>
  );
}
