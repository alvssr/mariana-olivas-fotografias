"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "./button";

export interface ConfirmationRequest {
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  /** Fecha o diálogo no início de ações com progresso exibido fora dele. */
  closeOnConfirm?: boolean;
  action: () => void | Promise<void>;
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Diálogo de confirmação reutilizável do Admin (padrão WAI-ARIA Dialog).
 * Toda ação destrutiva ou de persistência deve passar por aqui antes de
 * chamar a API, evitando confirmações nativas inconsistentes.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  tone = "primary",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    confirmRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !loading) {
        event.preventDefault();
        onCancel();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previous?.focus();
    };
  }, [loading, onCancel, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-md rounded-sm border border-border bg-surface p-gutter-lg shadow-xl"
      >
        <h2
          id={titleId}
          className="font-headline text-headline-md text-on-surface"
        >
          {title}
        </h2>
        <div
          id={descriptionId}
          className="mt-2 font-body text-body-md text-on-surface-muted"
        >
          {description}
        </div>
        <div className="mt-gutter-lg flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-11"
            disabled={loading}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            ref={confirmRef}
            type="button"
            variant={tone === "danger" ? "danger" : "primary"}
            size="sm"
            className="min-h-11"
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export interface ConfirmDialogController {
  request: ConfirmationRequest | null;
  loading: boolean;
  ask: (request: ConfirmationRequest) => void;
  cancel: () => void;
  confirm: () => void;
}

/** Hook para orquestrar o diálogo de confirmação com estado de carregamento. */
export function useConfirmDialog(): ConfirmDialogController {
  const [request, setRequest] = useState<ConfirmationRequest | null>(null);
  const [loading, setLoading] = useState(false);
  const pending = useRef<ConfirmationRequest | null>(null);
  const running = useRef(false);

  const ask = useCallback((next: ConfirmationRequest) => {
    if (pending.current || running.current) return;
    pending.current = next;
    setRequest(next);
  }, []);

  const cancel = useCallback(() => {
    if (running.current) return;
    pending.current = null;
    setRequest(null);
  }, []);

  const confirm = useCallback(() => {
    const next = pending.current;
    if (!next || running.current) return;
    running.current = true;
    pending.current = null;
    setLoading(true);
    if (next.closeOnConfirm) setRequest(null);
    void Promise.resolve()
      .then(next.action)
      .catch(() => undefined)
      .finally(() => {
        running.current = false;
        setLoading(false);
        setRequest(null);
      });
  }, []);

  return { request, loading, ask, cancel, confirm };
}
