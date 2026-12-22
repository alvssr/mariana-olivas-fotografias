"use client";

import { useEffect, useState } from "react";
import { deliveryReceiptSchema } from "@/application/dtos/cart";
import { downloadTokenSchema } from "@/application/dtos/common";
import { Alert } from "../ui/alert";
import { OrderDownloads } from "./order-downloads";
import type { z } from "zod";

/** Abre o comprovante de entrega em memória e lista somente as mídias do pedido. */
export function OrderDelivery() {
  const [delivery, setDelivery] = useState<{ token: string; receipt: z.infer<typeof deliveryReceiptSchema> } | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const token = downloadTokenSchema.parse(new URLSearchParams(location.hash.slice(1)).get("pedido"));
      const response = await fetch("/api/store/cart/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ downloadToken: token }),
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
      });
      if (!response.ok) throw new Error("Entrega indisponível.");
      const receipt = deliveryReceiptSchema.parse(await response.json());
      if (!controller.signal.aborted) {
        setDelivery({ token, receipt });
      }
    }
    void load()
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true);
      })
      .finally(() => {
        if (!controller.signal.aborted && location.hash) {
          history.replaceState(history.state, "", location.pathname + location.search);
        }
      });
    return () => controller.abort();
  }, []);

  if (unavailable) return <Alert tone="error">Link indisponível ou expirado. Solicite um novo link ao estúdio.</Alert>;
  if (!delivery) return <p role="status">Consultando o pedido…</p>;
  return <OrderDownloads groups={delivery.receipt.groups} token={delivery.token} autoDownload={() => true} />;
}
