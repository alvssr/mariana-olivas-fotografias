import { useEffect, useState } from "react";
import type { CheckoutPayment } from "@/application/dtos/checkout-payment";
import { Button, ButtonLink } from "../ui/button";

export function PaymentInstructions({ payment }: { payment: CheckoutPayment }) {
  const [copyStatus, setCopyStatus] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const expiration = payment.method === "PIX" ? Date.parse(payment.expirationDate) : null;
  useEffect(() => {
    if (expiration === null || expiration <= Date.now()) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= expiration) window.clearInterval(timer);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [expiration]);

  const code = payment.method === "PIX" ? payment.payload : payment.identificationField;
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyStatus("Código copiado.");
    } catch {
      setCopyStatus("Selecione o código para copiar manualmente.");
    }
  }

  if (payment.method === "PIX" && expiration !== null && now >= expiration) {
    return <p role="status">O QR Code expirou. Se você já pagou, aguarde a confirmação.</p>;
  }
  const seconds = expiration === null ? 0 : Math.ceil((expiration - now) / 1_000);
  return (
    <section aria-label={payment.method === "PIX" ? "Pagamento por Pix" : "Pagamento por boleto"}
      className="space-y-3 rounded-sm border border-border bg-soft-highlight p-4">
      {payment.method === "PIX" ? <>
        {/* eslint-disable-next-line @next/next/no-img-element -- QR Code PNG retornado em Base64 pelo Asaas. */}
        <img className="mx-auto max-w-full rounded-sm bg-white p-2" width={192} height={192}
          src={`data:image/png;base64,${payment.encodedImage}`} alt="QR Code para pagamento Pix" />
        <p className="text-body-sm">
          {seconds >= 86_400 && expiration !== null
            ? `Válido até ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(expiration)} (Brasília)`
            : `Expira em ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
        </p>
      </> : <p className="text-body-sm">Vencimento: {payment.dueDate.split("-").reverse().join("/")}</p>}
      <label className="flex flex-col gap-1 text-body-sm">
        {payment.method === "PIX" ? "Pix Copia e Cola" : "Linha digitável"}
        <input className="w-full rounded-sm border border-border bg-surface p-2" readOnly value={code} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void copy()}>{payment.method === "PIX" ? "Copiar código" : "Copiar linha digitável"}</Button>
        {payment.method === "BOLETO" && payment.bankSlipUrl &&
          <ButtonLink variant="secondary" href={payment.bankSlipUrl} target="_blank" rel="noopener noreferrer">Abrir PDF do boleto</ButtonLink>}
      </div>
      <p className="text-body-sm" role="status">{copyStatus}</p>
    </section>
  );
}
