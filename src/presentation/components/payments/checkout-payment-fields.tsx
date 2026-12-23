import { useEffect, useId, useState } from "react";
import { checkoutMethods, installmentQuoteOutputSchema, type CheckoutMethod } from "@/application/dtos/checkout-payment";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { cn } from "../ui/cn";

const labels: Record<CheckoutMethod, string> = { PIX: "Pix", CREDIT_CARD: "Cartão de crédito", BOLETO: "Boleto" };

export function PaymentMethods({ value, onChange, disabled }: {
  value: CheckoutMethod;
  onChange: (method: CheckoutMethod) => void;
  disabled: boolean;
}) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="grid grid-cols-3 gap-2 text-body-sm">
      <legend className="mb-2 font-semibold">Forma de pagamento</legend>
      {checkoutMethods.map((method) => (
        <label key={method} className={cn(
          "flex min-h-11 cursor-pointer items-center justify-center rounded-sm border px-2 text-center focus-within:ring-2 focus-within:ring-primary",
          value === method ? "border-primary bg-soft-highlight" : "border-border bg-surface",
        )}>
          <input className="sr-only" type="radio" name={name} checked={value === method} onChange={() => onChange(method)} />
          {labels[method]}
        </label>
      ))}
    </fieldset>
  );
}

export function digits(value: string) {
  return value.replace(/\D/g, "");
}

export function formatDocument(value: string): string {
  const document = digits(value).slice(0, 14);
  return document.length <= 11
    ? document.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3}\.\d{3})(\d)/, "$1.$2").replace(/(\.\d{3})(\d{1,2})$/, "$1-$2")
    : document.replace(/^(\d{2})(\d{3})(\d{3})(\d{1,4})(\d{0,2})$/, "$1.$2.$3/$4-$5").replace(/-$/, "");
}

export function readCardFields(form: HTMLFormElement) {
  const fields = new FormData(form);
  const value = (name: string) => String(fields.get(name) ?? "");
  const expiry = digits(value("cardExpiry"));
  const total = value("cardInstallmentTotal");
  return {
    holderName: value("cardHolder"), number: digits(value("cardNumber")),
    expiryMonth: expiry.slice(0, 2), expiryYear: expiry.length === 4 ? `20${expiry.slice(2)}` : "",
    ccv: digits(value("cardCcv")), postalCode: digits(value("cardPostalCode")),
    addressNumber: value("cardAddressNumber"), installments: Number(value("cardInstallments")),
    installmentTotalCents: total ? Number(total) : undefined,
  };
}

/** Keep PAN and CVV in the form only, never in React state or browser storage. */
export function clearCardFields(form: HTMLFormElement) {
  for (const name of ["cardNumber", "cardCcv"]) {
    const field = form.elements.namedItem(name);
    if (field instanceof HTMLInputElement) field.value = "";
  }
}

export function CardFields({ amountCents, disabled, quoteVersion }: {
  amountCents: number; disabled: boolean; quoteVersion: number;
}) {
  const id = useId();
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const [count, setCount] = useState(1);
  const [retry, setRetry] = useState(0);
  const [preview, setPreview] = useState<{ key: string; total: number | null } | null>(null);
  const maxCount = Math.min(12, Math.max(1, amountCents));
  const installments = Math.min(maxCount, count);
  const key = `${amountCents}:${installments}:${retry}:${quoteVersion}`;
  const total = preview?.key === key ? preview.total : undefined;

  useEffect(() => {
    if (installments === 1) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/payments/installment-quote", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ baseCents: amountCents, installments }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(28_000)]),
        });
        if (!response.ok) throw new Error();
        const quote = installmentQuoteOutputSchema.parse(await response.json());
        if (quote.baseCents !== amountCents || quote.installments !== installments || quote.totalCents < amountCents) throw new Error();
        if (!controller.signal.aborted) setPreview({ key, total: quote.totalCents });
      } catch {
        if (!controller.signal.aborted) setPreview({ key, total: null });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, amountCents, installments]);

  const installmentCents = total ? Math.floor(total / installments) : 0;
  const lastCents = total ? installmentCents + total % installments : 0;
  return (
    <fieldset disabled={disabled} className="grid grid-cols-2 gap-3">
      <legend className="mb-2 font-semibold">Dados do cartão e do titular</legend>
      <div className="col-span-2">
        <Input id={`${id}-holder`} name="cardHolder" label="Nome no cartão" required maxLength={120} autoComplete="cc-name" />
      </div>
      <div className="col-span-2">
        <Input id={`${id}-number`} name="cardNumber" label="Número do cartão" required inputMode="numeric" maxLength={23} autoComplete="cc-number"
          onChange={({ currentTarget }) => { currentTarget.value = digits(currentTarget.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 "); }} />
      </div>
      <Input id={`${id}-expiry`} name="cardExpiry" label="Validade" required inputMode="numeric" placeholder="MM/AA" maxLength={5} autoComplete="cc-exp"
        onChange={({ currentTarget }) => { currentTarget.value = digits(currentTarget.value).slice(0, 4).replace(/^(\d{2})(\d)/, "$1/$2"); }} />
      <Input id={`${id}-ccv`} name="cardCcv" label="CVV" required inputMode="numeric" type="password" maxLength={4} autoComplete="off"
        onChange={({ currentTarget }) => { currentTarget.value = digits(currentTarget.value).slice(0, 4); }} />
      <Input id={`${id}-cep`} name="cardPostalCode" label="CEP do titular" required inputMode="numeric" maxLength={9} autoComplete="postal-code"
        onChange={({ currentTarget }) => { currentTarget.value = digits(currentTarget.value).slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2"); }} />
      <Input id={`${id}-address`} name="cardAddressNumber" label="Número do endereço" required maxLength={20} />
      <label className="col-span-2 flex flex-col gap-2 text-body-sm">
        Parcelas
        <select name="cardInstallments" className="min-h-11 rounded-sm border border-border bg-surface px-3"
          value={installments} onChange={(event) => { setPreview(null); setCount(Number(event.target.value)); }}>
          <option value={1}>1× de {currency.format(amountCents / 100)}</option>
          {Array.from({ length: maxCount - 1 }, (_, index) => (
            <option key={index + 2} value={index + 2}>{index + 2}× com taxa de parcelamento</option>
          ))}
        </select>
      </label>
      {installments > 1 && <div className="col-span-2 space-y-2 text-body-sm">
        <input type="hidden" name="cardInstallmentTotal" value={total ?? ""} />
        {total ? <p role="status">
          {installments}× de {currency.format(installmentCents / 100)}
          {lastCents !== installmentCents && ` (última: ${currency.format(lastCents / 100)})`}.{" "}
          Taxa de parcelamento: {currency.format((total - amountCents) / 100)}.{" "}
          <strong>Total: {currency.format(total / 100)}</strong>.
        </p> : total === null ? <>
          <Alert tone="error">Não foi possível calcular o parcelamento.</Alert>
          <Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>Atualizar parcelas</Button>
        </> : <p role="status">Calculando o total do parcelamento…</p>}
      </div>}
    </fieldset>
  );
}
