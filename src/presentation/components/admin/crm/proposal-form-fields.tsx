import type { AdminQuoteRequest } from "@/application/dtos/admin";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { formatCents } from "./proposal-format";
import type { ProposalPrepValues, ProposalTotals } from "./proposal-prep";
import type { MoneyField, ProposalPrepFieldChange } from "./use-proposal-prep-modal";

const PAYMENT_CONDITIONS = [
  "Pix",
  "Cartão de crédito",
  "Cartão de débito",
  "Boleto",
  "Entrada/Sinal + saldo na entrega",
  "Parcelamento",
];

const PERCENT_SCALE = 100;

interface ProposalFormFieldsProps {
  quote: AdminQuoteRequest;
  eventDate: string;
  values: ProposalPrepValues;
  moneyText: Record<MoneyField, string>;
  totals: ProposalTotals;
  setField: ProposalPrepFieldChange;
  setMoney: (field: MoneyField, raw: string) => void;
  setDepositPercent: (percent: number) => void;
}

function depositPercent(depositCents: number, totalCents: number, clamp = true) {
  if (totalCents <= 0) return 0;
  const displayedDeposit = clamp ? Math.min(depositCents, totalCents) : depositCents;
  return Math.round((displayedDeposit / totalCents) * PERCENT_SCALE);
}

function ServiceFields({
  quote,
  eventDate,
  values,
  setField,
}: Pick<ProposalFormFieldsProps, "quote" | "eventDate" | "values" | "setField">) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="font-title text-title-md text-on-surface">
        Detalhes do serviço
      </h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Input
            label="Título/pacote"
            name="proposalTitle"
            value={values.title}
            onChange={(event) => setField("title", event.target.value)}
            required
            maxLength={200}
            autoFocus
          />
        </div>
        <Input
          label="Categoria / tipo de ensaio"
          name="serviceType"
          value={values.serviceType}
          onChange={(event) => setField("serviceType", event.target.value)}
          maxLength={120}
        />
        <Input
          label="Data do evento"
          name="eventDate"
          value={eventDate}
          readOnly
          disabled
          hint="Definida no lead recebido pelo formulário."
        />
        <Input
          label="Local"
          name="eventLocation"
          value={quote.location}
          readOnly
          disabled
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Duração (min)"
            name="durationMinutes"
            type="number"
            min={0}
            max={1440}
            value={values.durationMinutes}
            onChange={(event) => setField("durationMinutes", Number(event.target.value) || 0)}
          />
          <Input
            label="Fotos incluídas"
            name="includedPhotos"
            type="number"
            min={0}
            max={10000}
            value={values.includedPhotos}
            onChange={(event) => setField("includedPhotos", Number(event.target.value) || 0)}
          />
        </div>
        <Input
          label="Prazo de entrega (dias)"
          name="deadlineDays"
          type="number"
          min={0}
          max={3650}
          value={values.deadlineDays}
          onChange={(event) => setField("deadlineDays", Number(event.target.value) || 0)}
        />
        <Input
          label="Validade da proposta"
          name="expiresAt"
          type="date"
          value={values.expiresAt}
          onChange={(event) => setField("expiresAt", event.target.value)}
          required
        />
        <div className="md:col-span-2">
          <Textarea
            label="Escopo / observações detalhadas"
            name="scopeNotes"
            value={values.scopeNotes}
            maxLength={2000}
            onChange={(event) => setField("scopeNotes", event.target.value)}
          />
        </div>
      </div>
    </section>
  );
}

function PricingFields({
  values,
  moneyText,
  totals,
  setMoney,
  setDepositPercent,
}: Pick<ProposalFormFieldsProps, "values" | "moneyText" | "totals" | "setMoney" | "setDepositPercent">) {
  return (
    <section className="flex flex-col gap-4 border-t border-border pt-5">
      <h3 className="font-title text-title-md text-on-surface">
        Valores
      </h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Input
          label="Valor base (R$)"
          name="baseValue"
          inputMode="decimal"
          value={moneyText.base}
          onChange={(event) =>
            setMoney("base", event.target.value)
          }
          placeholder="0,00"
          required
        />
        <Input
          label="Valor por foto extra (R$)"
          name="extraPhotoPrice"
          inputMode="decimal"
          value={moneyText.extraPhoto}
          onChange={(event) =>
            setMoney("extraPhoto", event.target.value)
          }
          placeholder="0,00"
        />
        <Input
          label="Taxa de deslocamento/adicionais (R$)"
          name="travelFee"
          inputMode="decimal"
          value={moneyText.travelFee}
          onChange={(event) =>
            setMoney("travelFee", event.target.value)
          }
          placeholder="0,00"
        />
        <Input
          label="Desconto (R$)"
          name="discount"
          inputMode="decimal"
          value={moneyText.discount}
          onChange={(event) =>
            setMoney("discount", event.target.value)
          }
          placeholder="0,00"
        />
        <Input
          label="Sinal / entrada (R$)"
          name="deposit"
          inputMode="decimal"
          value={moneyText.deposit}
          onChange={(event) =>
            setMoney("deposit", event.target.value)
          }
          placeholder="0,00"
        />
        <Input
          label="Sinal (%)"
          name="depositPercent"
          type="number"
          min={0}
          max={100}
          value={depositPercent(values.depositCents, totals.totalCents)}
          onChange={(event) => setDepositPercent(Number(event.target.value) || 0)}
        />
        <div className="flex flex-col justify-center gap-1 rounded-sm border border-primary/30 bg-soft-highlight p-3">
          <p className="font-body text-body-sm text-on-surface-muted">
            Total calculado em tempo real
          </p>
          <p className="font-title text-title-md text-on-surface tabular-nums">
            {formatCents(totals.totalCents)}
          </p>
          <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
            Subtotal {formatCents(totals.subtotalCents)} · Saldo{" "}
            {formatCents(totals.remainingCents)}
          </p>
        </div>
      </div>
    </section>
  );
}

function PaymentFields({
  values,
  totalCents,
  setField,
}: Pick<ProposalFormFieldsProps, "values" | "setField"> & { totalCents: number }) {
  return (
    <section className="flex flex-col gap-4 border-t border-border pt-5">
      <h3 className="font-title text-title-md text-on-surface">
        Formas de pagamento
      </h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="paymentCondition"
            className="font-sans text-label-md text-on-surface"
          >
            Condição de pagamento
          </label>
          <select
            id="paymentCondition"
            name="paymentCondition"
            value={values.paymentCondition}
            onChange={(event) => setField("paymentCondition", event.target.value)}
            className="min-h-11 w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          >
            {Array.from(
              new Set([...PAYMENT_CONDITIONS, values.paymentCondition]),
            )
              .filter(Boolean)
              .map((condition) => (
                <option key={condition} value={condition}>
                  {condition}
                </option>
              ))}
          </select>
        </div>
        <div className="flex flex-col justify-end">
          <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
            Sinal configurado: {formatCents(values.depositCents)} (
            {depositPercent(values.depositCents, totalCents, false)}
            % do total)
          </p>
        </div>
        <div className="md:col-span-2">
          <Textarea
            label="Instruções de pagamento"
            name="paymentTerms"
            value={values.paymentTerms}
            maxLength={1000}
            onChange={(event) => setField("paymentTerms", event.target.value)}
            placeholder="Ex.: Sinal de 30% via Pix para reserva da data; saldo em até 2x na entrega."
          />
        </div>
      </div>
    </section>
  );
}

/** Renderiza os campos de serviço, valores e pagamento da proposta. */
export function ProposalFormFields({
  quote,
  eventDate,
  values,
  moneyText,
  totals,
  setField,
  setMoney,
  setDepositPercent,
}: ProposalFormFieldsProps) {
  return (
    <>
      <ServiceFields quote={quote} eventDate={eventDate} values={values} setField={setField} />
      <PricingFields
        values={values}
        moneyText={moneyText}
        totals={totals}
        setMoney={setMoney}
        setDepositPercent={setDepositPercent}
      />
      <PaymentFields values={values} totalCents={totals.totalCents} setField={setField} />
    </>
  );
}
