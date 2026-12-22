"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { CartOrderOutput } from "@/application/dtos/cart";
import { requestOriginalDownloadOutputSchema } from "@/application/dtos/galleries";
import { fetchOriginal, saveOriginal } from "../gallery/save-original";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { PasswordInput } from "../ui/password-input";
import { CartTotals } from "./cart-summary";

type DeliveryGroup = CartOrderOutput["groups"][number];

/** Solicita anexos temporários sob demanda, sem guardar o original ou a URL no aplicativo. */
export function OrderDownloads({ groups, token, initialPins, autoDownload }: {
  groups: readonly DeliveryGroup[];
  token: string;
  initialPins?: ReadonlyMap<string, string>;
  autoDownload: () => boolean;
}) {
  const [pins, setPins] = useState(() => new Map(initialPins));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [manualFile, setManualFile] = useState<{ photoId: string; url: string; fileName: string } | null>(null);
  const attempted = useRef(false);
  const request = useRef<AbortController | null>(null);
  const albums = groups.map((group) => {
    const isPrivate = group.kind === "PRIVATE_EXTRA";
    const pin = pins.get(group.albumId) ?? "";
    const media = isPrivate
      ? (group.privateMedia ?? []).map((photoId, index) => ({ photoId, fileName: `Arquivo ${index + 1}` }))
      : group.publicPhotos;
    return { group, isPrivate, pin, files: media.map((photo) => ({ ...photo, galleryId: group.albumId, isPrivate, pin })) };
  });
  const ready = albums.flatMap(({ isPrivate, pin, files }) => !isPrivate || pin.trim() ? files : []);

  async function download(selected: typeof ready, manual = false) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    if (manual) setManualFile(null);
    try {
      // shortcut: anexos separados; use os botões individuais se o navegador bloquear downloads múltiplos.
      for (const { galleryId, photoId, fileName: label, isPrivate, pin } of selected) {
        const response = await fetch("/api/galleries/download", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ galleryId, photoId, downloadToken: token, ...(isPrivate ? { pin } : {}) }),
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
        });
        if (!response.ok) {
          setError(isPrivate ? "Download indisponível. Confira o PIN e a validade do link." : "Download indisponível. Confira a validade do link.");
          return;
        }
        const { url, fileName } = requestOriginalDownloadOutputSchema.parse(await response.json());
        if (manual) {
          const original = await fetchOriginal(url, controller.signal);
          setManualFile({ photoId, url: URL.createObjectURL(original), fileName: fileName ?? label });
        } else {
          await saveOriginal(url, fileName ?? label, controller.signal);
        }
      }
    } catch {
      if (!controller.signal.aborted) setError("Falha ao iniciar o download. Tente novamente.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const startAutomatically = useEffectEvent(() => {
    if (attempted.current || !ready.length || !autoDownload()) return;
    attempted.current = true;
    void download(ready);
  });
  useEffect(() => {
    const timer = window.setTimeout(() => startAutomatically(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!manualFile) return;
    const timer = window.setTimeout(() => setManualFile(null), 60_000);
    return () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(manualFile.url);
    };
  }, [manualFile]);

  if (!albums.length) return <p className="text-body-sm">Nenhum original disponível neste pedido.</p>;
  return (
    <div className="space-y-4">
      {ready.length > 1 && <Button variant="secondary" disabled={busy}
        onClick={() => void download(ready)}>Baixar todos os disponíveis</Button>}
      {albums.map(({ group, isPrivate, pin, files }) => (
        <section key={group.albumId} className="space-y-2 rounded-sm border border-border bg-surface p-4">
          <h3 className="font-semibold">{group.title}</h3>
          <p className="text-body-sm">{group.photoCount} foto(s) · {group.videoCount} vídeo(s)</p>
          {"totalCents" in group && <CartTotals {...group} />}
          {!files.length ? <p className="text-body-sm">Nenhum original disponível neste álbum.</p> : (
            <>
              {isPrivate && <PasswordInput label="PIN do álbum privado" name={`delivery-pin-${group.albumId}`}
                autoComplete="off" value={pin} onChange={(event) => {
                  setPins(new Map(pins).set(group.albumId, event.target.value));
                }} />}
              <ul className="space-y-2">
                {files.map((file) => (
                  <li className="flex flex-wrap items-center justify-between gap-2 text-body-sm" key={file.photoId}>
                    <span className="wrap-anywhere">{file.fileName}</span>
                    {manualFile?.photoId === file.photoId ? (
                      <ButtonLink variant="secondary" className="min-h-11" size="sm"
                        href={manualFile.url} download={manualFile.fileName} prefetch={false}>Salvar original</ButtonLink>
                    ) : (
                      <Button variant="secondary" className="min-h-11" size="sm" disabled={busy || (isPrivate && !pin.trim())}
                        onClick={() => void download([file], true)}>Baixar original</Button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ))}
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
