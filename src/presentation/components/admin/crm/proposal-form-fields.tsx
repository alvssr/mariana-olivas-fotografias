import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { formatCents, formatDurationMinutes } from "./proposal-format";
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
  eventDate: string;
  showLegacyScope: boolean;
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
  eventDate,
  showLegacyScope,
  values,
  setField,
}: Pick<ProposalFormFieldsProps, "eventDate" | "showLegacyScope" | "values" | "setField">) {
  const { serviceDetails } = values;
  const duration = formatDurationMinutes(values.durationMinutes);
  function setDetail<K extends keyof typeof serviceDetails>(key: K, value: (typeof serviceDetails)[K]) {
    setField("serviceDetails", { ...serviceDetails, [key]: value });
  }

  return (
    <>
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
          label="Local / endereço do evento"
          name="eventLocation"
          value={serviceDetails.eventLocation}
          onChange={(event) => setDetail("eventLocation", event.target.value)}
          maxLength={400}
          required
        />
        <Input
          label="Horário de início"
          name="eventTime"
          type="time"
          value={serviceDetails.eventTime ?? ""}
          onChange={(event) => setDetail("eventTime", event.target.value || null)}
        />
        <Input
          label="Duração (min)"
          name="durationMinutes"
          type="number"
          min={0}
          max={1440}
          value={values.durationMinutes}
          hint={duration ? `${duration} (${values.durationMinutes} min)` : undefined}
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
        <Input
          label="Validade da proposta"
          name="expiresAt"
          type="date"
          value={values.expiresAt}
          onChange={(event) => setField("expiresAt", event.target.value)}
          required
        />
        <div className="md:col-span-2">
          <Textarea label="Mensagem de apresentação (opcional)" name="introduction"
            value={serviceDetails.introduction} maxLength={2000}
            onChange={(event) => setDetail("introduction", event.target.value)} />
        </div>
        <Textarea label="O que está incluído" name="includedScope"
          value={serviceDetails.includedScope} maxLength={2000}
          onChange={(event) => setDetail("includedScope", event.target.value)} />
        <Textarea label="O que não está incluído / observações" name="excludedScope"
          value={serviceDetails.excludedScope} maxLength={2000}
          onChange={(event) => setDetail("excludedScope", event.target.value)} />
        {showLegacyScope ? (
          <div className="md:col-span-2">
            <Textarea label="Escopo e observações da proposta anterior" name="scopeNotes"
              value={values.scopeNotes} maxLength={2000}
              onChange={(event) => setField("scopeNotes", event.target.value)} />
          </div>
        ) : null}
      </div>
    </section>
    <section className="flex flex-col gap-4 border-t border-border pt-5">
      <h3 className="font-title text-title-md text-on-surface">Prazos e entrega</h3>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Input label="Prazo de prévia/seleção (dias úteis)" name="previewBusinessDays"
          type="number" min={0} max={3650} value={serviceDetails.previewBusinessDays ?? ""}
          onChange={(event) => setDetail("previewBusinessDays", event.target.value === "" ? null : event.target.valueAsNumber)} />
        <Input label="Prazo de entrega final (dias úteis)" name="finalDeliveryBusinessDays"
          type="number" min={0} max={3650} value={serviceDetails.finalDeliveryBusinessDays ?? ""}
          hint={values.deadlineDays > 0 ? `Prazo anterior: ${values.deadlineDays} dia(s). Preencha para substituir por dias úteis.` : undefined}
          onChange={(event) => setDetail("finalDeliveryBusinessDays", event.target.value === "" ? null : event.target.valueAsNumber)} />
      </div>
      <label className="flex min-h-11 items-center gap-3 font-body text-body-md text-on-surface">
        <input type="checkbox" name="includesRaw" checked={serviceDetails.includesRaw}
          className="size-4 accent-primary"
          onChange={(event) => setDetail("includesRaw", event.target.checked)} />
        Arquivos brutos (RAW): {serviceDetails.includesRaw ? "Inclusos" : "Não inclusos"}
      </label>
    </section>
    </>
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
          label="Taxa de deslocamento (R$)"
          name="travelFee"
          inputMode="decimal"
          value={moneyText.travelFee}
          onChange={(event) =>
            setMoney("travelFee", event.target.value)
          }
          placeholder="0,00"
        />
        <Input label="Outros adicionais (R$)" name="additionalFee" inputMode="decimal"
          value={moneyText.additionalFee} onChange={(event) => setMoney("additionalFee", event.target.value)}
          placeholder="0,00" />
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
        <Input label="Valor da hora extra (R$) (opcional)" name="extraHourPrice" inputMode="decimal"
          value={moneyText.extraHour} onChange={(event) => setMoney("extraHour", event.target.value)}
          placeholder="0,00" />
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
          {totals.remainingCents > 0 ? (
            <p className="break-words font-body text-body-sm text-on-surface-muted">
              Condição do saldo: {values.serviceDetails.balanceTerms.trim() || "A definir"}
            </p>
          ) : null}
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
  const { serviceDetails } = values;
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
            label="Vencimento / condição do saldo restante"
            name="balanceTerms"
            value={serviceDetails.balanceTerms}
            maxLength={1000}
            onChange={(event) => setField("serviceDetails", { ...serviceDetails, balanceTerms: event.target.value })}
            required
          />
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
  eventDate,
  showLegacyScope,
  values,
  moneyText,
  totals,
  setField,
  setMoney,
  setDepositPercent,
}: ProposalFormFieldsProps) {
  return (
    <>
      <ServiceFields eventDate={eventDate} showLegacyScope={showLegacyScope} values={values} setField={setField} />
      <PricingFields
        values={values}
        moneyText={moneyText}
        totals={totals}
        setMoney={setMoney}
        setDepositPercent={setDepositPercent}
      />
      <PaymentFields values={values} totalCents={totals.totalCents} setField={setField} />
      <details className="rounded-sm border border-border p-4">
        <summary className="cursor-pointer font-title text-title-md text-on-surface">Regras e condições</summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <Textarea label="Remarcação e chuva em externas" name="reschedulingTerms"
            value={values.serviceDetails.reschedulingTerms} maxLength={2000}
            onChange={(event) => setField("serviceDetails", { ...values.serviceDetails, reschedulingTerms: event.target.value })} />
          <Textarea label="Direitos de uso e autorização de portfólio" name="usageTerms"
            value={values.serviceDetails.usageTerms} maxLength={2000}
            onChange={(event) => setField("serviceDetails", { ...values.serviceDetails, usageTerms: event.target.value })} />
        </div>
      </details>
    </>
  );
}
