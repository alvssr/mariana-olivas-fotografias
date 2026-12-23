"use client";

import { PhoneInput } from "../ui/phone-input";

import { useState, type FormEvent } from "react";
import {
  createQuoteRequestInputSchema,
  createQuoteRequestOutputSchema,
  type CreateQuoteRequestOutput,
} from "@/application/dtos/quotes";
import { Alert } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";

const EVENT_TYPE_OPTIONS = [
  {
    value: "Casamento",
    description: "Cerimônia, celebração e ensaio do casal.",
  },
  {
    value: "Gestante",
    description: "Ensaio de gestação em estúdio ou externo.",
  },
  {
    value: "Família",
    description: "Registros afetivos em casa, no campo ou na cidade.",
  },
  {
    value: "Retrato autoral",
    description: "Sessão individual editorial com direção gentil.",
  },
  {
    value: "Ensaio editorial",
    description: "Projetos autorais, marcas e campanhas.",
  },
  {
    value: "Outro",
    description: "Conte o tipo de evento no campo abaixo.",
  },
] as const;

const PACKAGE_OPTIONS = [
  {
    value: "Essencial",
    description: "Cobertura objetiva com curadoria e galeria online.",
  },
  {
    value: "Editorial",
    description: "Mais tempo de ensaio, direção e seleção ampliada.",
  },
  {
    value: "Celebração completa",
    description: "Cobertura estendida do início ao fim do evento.",
  },
  {
    value: "Ainda não sei",
    description: "Quero uma recomendação do estúdio.",
  },
] as const;

const STEPS = [
  { label: "Ensaio ou evento", short: "Ensaio" },
  { label: "Data e local", short: "Data" },
  { label: "Pacote e preferências", short: "Pacote" },
  { label: "Dados de contato", short: "Contato" },
] as const;

type StepIndex = 0 | 1 | 2 | 3;

type QuoteField =
  | "eventType"
  | "eventDate"
  | "eventTime"
  | "location"
  | "notes"
  | "clientName"
  | "email"
  | "phone"
  | "privacyConsent";

type FieldErrors = Partial<Record<QuoteField, string>>;

interface QuoteFormValues {
  eventType: string;
  customEventType: string;
  eventDate: string;
  eventTime: string;
  location: string;
  packagePreference: string;
  notes: string;
  clientName: string;
  email: string;
  phone: string;
  privacyConsent: boolean;
}

interface ApiErrorBody {
  error?: string;
  message?: string;
  issues?: Array<{ path: string; message: string }>;
}

const INITIAL_VALUES: QuoteFormValues = {
  eventType: "",
  customEventType: "",
  eventDate: "",
  eventTime: "",
  location: "",
  packagePreference: "",
  notes: "",
  clientName: "",
  email: "",
  phone: "",
  privacyConsent: false,
};

const FIELD_STEP: Record<QuoteField, StepIndex> = {
  eventType: 0,
  eventDate: 1,
  eventTime: 1,
  location: 1,
  notes: 2,
  clientName: 3,
  email: 3,
  phone: 3,
  privacyConsent: 3,
};

function firstIssueMessage(result: {
  success: boolean;
  error?: { issues: Array<{ message: string }> };
}): string | undefined {
  if (result.success) return undefined;
  return result.error?.issues[0]?.message;
}

function effectiveEventType(values: QuoteFormValues): string {
  return values.eventType === "Outro"
    ? values.customEventType.trim()
    : values.eventType.trim();
}

function composeMessage(values: QuoteFormValues): string | undefined {
  const parts: string[] = [];
  if (values.packagePreference) {
    parts.push(`Pacote de interesse: ${values.packagePreference}`);
  }
  const notes = values.notes.trim();
  if (notes) {
    parts.push(`Preferências: ${notes}`);
  }
  return parts.length > 0 ? parts.join("\n") : undefined;
}

function buildPayload(values: QuoteFormValues) {
  return {
    clientName: values.clientName.trim(),
    email: values.email.trim(),
    phone: values.phone.trim(),
    eventType: effectiveEventType(values),
    eventDate: values.eventDate,
    eventTime: values.eventTime || undefined,
    location: values.location.trim(),
    message: composeMessage(values),
    privacyConsent: values.privacyConsent,
  };
}

function formatDateOnly(value: string): string {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function QuoteForm() {
  const [step, setStep] = useState<StepIndex>(0);
  const [values, setValues] = useState<QuoteFormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{
    result: CreateQuoteRequestOutput;
    eventType: string;
    eventDate: string;
    location: string;
  } | null>(null);

  function clearError(field: QuoteField) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function updateValue<K extends keyof QuoteFormValues>(
    key: K,
    value: QuoteFormValues[K],
    field?: QuoteField,
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    if (field) clearError(field);
    setFormError(null);
  }

  function validateStep(target: StepIndex): FieldErrors {
    const schema = createQuoteRequestInputSchema.shape;
    const nextErrors: FieldErrors = {};

    if (target === 0) {
      const message = firstIssueMessage(
        schema.eventType.safeParse(effectiveEventType(values)),
      );
      if (message) nextErrors.eventType = message;
    }

    if (target === 1) {
      const dateMessage = firstIssueMessage(
        schema.eventDate.safeParse(values.eventDate),
      );
      if (dateMessage) {
        nextErrors.eventDate = values.eventDate
          ? dateMessage
          : "Informe a data do ensaio ou evento.";
      }
      const timeMessage = firstIssueMessage(schema.eventTime.safeParse(values.eventTime || undefined));
      if (timeMessage) nextErrors.eventTime = timeMessage;
      const locationMessage = firstIssueMessage(
        schema.location.safeParse(values.location.trim()),
      );
      if (locationMessage) nextErrors.location = locationMessage;
    }

    if (target === 2) {
      const message = firstIssueMessage(
        schema.message.safeParse(composeMessage(values)),
      );
      if (message) nextErrors.notes = message;
    }

    if (target === 3) {
      const nameMessage = firstIssueMessage(
        schema.clientName.safeParse(values.clientName.trim()),
      );
      if (nameMessage) nextErrors.clientName = nameMessage;

      const emailMessage = firstIssueMessage(
        schema.email.safeParse(values.email.trim()),
      );
      if (emailMessage) {
        nextErrors.email = values.email.trim()
          ? emailMessage
          : "Informe seu e-mail.";
      }

      const phoneMessage = firstIssueMessage(
        schema.phone.safeParse(values.phone.trim()),
      );
      if (phoneMessage) {
        nextErrors.phone = values.phone.trim()
          ? phoneMessage
          : "Informe um telefone com DDD.";
      }

      const consentMessage = firstIssueMessage(
        schema.privacyConsent.safeParse(values.privacyConsent),
      );
      if (consentMessage) nextErrors.privacyConsent = consentMessage;
    }

    return nextErrors;
  }

  function validateContactOnBlur(field: "email" | "phone") {
    const value = values[field].trim();
    if (!value) return;
    const message = firstIssueMessage(
      createQuoteRequestInputSchema.shape[field].safeParse(value),
    );
    if (!message) return;
    setErrors((current) => ({ ...current, [field]: message }));
  }

  function goNext() {
    const stepErrors = validateStep(step);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) return;
    setStep((current) => (current < 3 ? ((current + 1) as StepIndex) : current));
  }

  function goBack() {
    setErrors({});
    setFormError(null);
    setStep((current) => (current > 0 ? ((current - 1) as StepIndex) : current));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (step < 3) {
      goNext();
      return;
    }

    const payload = buildPayload(values);
    const parsed = createQuoteRequestInputSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      let firstStep: StepIndex | null = null;
      for (const issue of parsed.error.issues) {
        const rawPath = issue.path[0];
        const field: QuoteField | null =
          rawPath === "message"
            ? "notes"
            : rawPath === "eventType" ||
                rawPath === "eventDate" ||
                rawPath === "eventTime" ||
                rawPath === "location" ||
                rawPath === "clientName" ||
                rawPath === "email" ||
                rawPath === "phone" ||
                rawPath === "privacyConsent"
              ? rawPath
              : null;
        if (!field) continue;
        if (!nextErrors[field]) nextErrors[field] = issue.message;
        if (firstStep === null) firstStep = FIELD_STEP[field];
      }
      setErrors(nextErrors);
      if (firstStep !== null) setStep(firstStep);
      setFormError("Revise os campos destacados antes de enviar.");
      return;
    }

    setSubmitting(true);
    setErrors({});
    setFormError(null);

    try {
      const response = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const errorBody = (body ?? {}) as ApiErrorBody;
        if (Array.isArray(errorBody.issues)) {
          const nextErrors: FieldErrors = {};
          let firstStep: StepIndex | null = null;
          for (const issue of errorBody.issues) {
            const rawPath = issue.path;
            const field: QuoteField | null =
              rawPath === "message"
                ? "notes"
                : rawPath === "eventType" ||
                    rawPath === "eventDate" ||
                    rawPath === "eventTime" ||
                    rawPath === "location" ||
                    rawPath === "clientName" ||
                    rawPath === "email" ||
                    rawPath === "phone" ||
                    rawPath === "privacyConsent"
                  ? rawPath
                  : null;
            if (!field) continue;
            if (!nextErrors[field]) nextErrors[field] = issue.message;
            if (firstStep === null) firstStep = FIELD_STEP[field];
          }
          setErrors(nextErrors);
          if (firstStep !== null) setStep(firstStep);
        }
        setFormError(
          errorBody.message ??
            "Não foi possível enviar sua solicitação agora. Tente novamente.",
        );
        return;
      }

      const output = createQuoteRequestOutputSchema.safeParse(body);
      if (!output.success) {
        setFormError(
          "Recebemos uma resposta inesperada do servidor. Tente novamente.",
        );
        return;
      }

      setSubmitted({
        result: output.data,
        eventType: effectiveEventType(values),
        eventDate: values.eventDate,
        location: values.location.trim(),
      });
    } catch {
      setFormError(
        "Falha de conexão ao enviar a solicitação. Verifique sua internet e tente novamente.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <Card className="flex flex-col gap-6 p-6 md:p-8">
        <div className="flex flex-col gap-3">
          <Badge>Solicitação recebida</Badge>
          <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
            Recebemos o seu pedido de orçamento.
          </h2>
          <p className="max-w-prose font-body text-body-lg text-on-surface-muted">
            A Mariana vai analisar as informações do seu{" "}
            <strong className="text-on-surface">{submitted.eventType}</strong>
            {submitted.eventDate
              ? ` em ${formatDateOnly(submitted.eventDate)}`
              : ""}
            {submitted.location ? `, em ${submitted.location}` : ""}, e
            responder com uma proposta personalizada em até 24 horas úteis.
          </p>
        </div>

        <dl className="grid grid-cols-1 gap-4 border-y border-border py-5 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="font-label text-label-md uppercase tracking-widest text-on-surface-muted">
              Protocolo
            </dt>
            <dd className="break-all font-sans text-title-md text-on-surface">
              {submitted.result.id}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="font-label text-label-md uppercase tracking-widest text-on-surface-muted">
              Recebido em
            </dt>
            <dd className="font-sans text-title-md text-on-surface tabular-nums">
              {new Intl.DateTimeFormat("pt-BR", {
                dateStyle: "long",
                timeStyle: "short",
                timeZone: "America/Sao_Paulo",
              }).format(new Date(submitted.result.createdAt))}
            </dd>
          </div>
        </dl>

        <Alert tone="info" title="Próximos passos">
          <p>
            Guarde o número do protocolo. Quando a proposta comercial estiver
            pronta, você receberá um link exclusivo com os valores, o resumo do
            sinal e o botão de aceite digital.
          </p>
        </Alert>

        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/portfolio" variant="secondary">
            Explorar portfólio
          </ButtonLink>
          <ButtonLink href="/">Voltar ao início</ButtonLink>
        </div>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col gap-6 p-6 md:p-8">
      <div className="flex flex-col gap-3">
        <ol className="grid grid-cols-4 gap-2" aria-label="Etapas do orçamento">
          {STEPS.map((item, index) => {
            const state =
              index === step ? "current" : index < step ? "done" : "upcoming";
            return (
              <li key={item.label} className="flex flex-col gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1 w-full rounded-full transition-colors duration-200",
                    state === "upcoming" ? "bg-border" : "bg-primary",
                  )}
                />
                <span
                  aria-current={state === "current" ? "step" : undefined}
                  className={cn(
                    "font-label text-label-md",
                    state === "current"
                      ? "text-primary"
                      : "text-on-surface-muted",
                  )}
                >
                  <span className="sm:hidden">
                    {index + 1}. {item.short}
                  </span>
                  <span className="max-sm:hidden">
                    {index + 1}. {item.label}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
        <p className="font-body text-body-sm text-on-surface-muted" aria-live="polite">
          Etapa {step + 1} de {STEPS.length} · {STEPS[step].label}
        </p>
      </div>

      {formError ? (
        <Alert title="Não foi possível enviar">
          <p>{formError}</p>
        </Alert>
      ) : null}

      <form className="flex flex-col gap-6" onSubmit={handleSubmit} noValidate>
        {step === 0 ? (
          <fieldset className="flex flex-col gap-4">
            <legend className="font-title text-title-md text-on-surface">
              Que tipo de ensaio ou evento você deseja registrar?
            </legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {EVENT_TYPE_OPTIONS.map((option) => {
                const selected = values.eventType === option.value;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-sm border p-4 transition-colors duration-200 focus-within:ring-2 focus-within:ring-primary",
                      selected
                        ? "border-primary bg-soft-highlight"
                        : "border-border bg-surface hover:border-primary",
                    )}
                  >
                    <input
                      type="radio"
                      name="eventType"
                      value={option.value}
                      checked={selected}
                      onChange={() =>
                        updateValue("eventType", option.value, "eventType")
                      }
                      className="mt-1 size-4 accent-primary"
                    />
                    <span className="flex flex-col gap-1">
                      <span className="font-title text-title-md text-on-surface">
                        {option.value}
                      </span>
                      <span className="font-body text-body-sm text-on-surface-muted">
                        {option.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {values.eventType === "Outro" ? (
              <Input
                label="Qual o tipo de evento?"
                name="customEventType"
                value={values.customEventType}
                onChange={(event) =>
                  updateValue("customEventType", event.target.value, "eventType")
                }
                placeholder="Ex.: Batizado, aniversário de 15 anos..."
                error={errors.eventType}
                required
                maxLength={80}
              />
            ) : errors.eventType ? (
              <p className="font-sans text-body-sm text-error" role="alert">
                {errors.eventType}
              </p>
            ) : null}
          </fieldset>
        ) : null}

        {step === 1 ? (
          <div className="flex flex-col gap-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="Data do ensaio ou evento"
                name="eventDate"
                type="date"
                value={values.eventDate}
                onChange={(event) => updateValue("eventDate", event.target.value, "eventDate")}
                error={errors.eventDate}
                required
              />
              <Input
                label="Horário previsto (opcional)"
                name="eventTime"
                type="time"
                value={values.eventTime}
                onChange={(event) => updateValue("eventTime", event.target.value, "eventTime")}
                error={errors.eventTime}
              />
            </div>
            <Input
              label="Local"
              name="location"
              value={values.location}
              onChange={(event) =>
                updateValue("location", event.target.value, "location")
              }
              placeholder="Cidade, bairro ou nome do espaço"
              hint="Atendemos São Paulo e viagens sob consulta."
              error={errors.location}
              required
              maxLength={200}
            />
          </div>
        ) : null}

        {step === 2 ? (
          <div className="flex flex-col gap-5">
            <fieldset className="flex flex-col gap-4">
              <legend className="font-title text-title-md text-on-surface">
                Qual formato combina mais com o seu momento?
              </legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {PACKAGE_OPTIONS.map((option) => {
                  const selected = values.packagePreference === option.value;
                  return (
                    <label
                      key={option.value}
                      className={cn(
                        "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-sm border p-4 transition-colors duration-200 focus-within:ring-2 focus-within:ring-primary",
                        selected
                          ? "border-primary bg-soft-highlight"
                          : "border-border bg-surface hover:border-primary",
                      )}
                    >
                      <input
                        type="radio"
                        name="packagePreference"
                        value={option.value}
                        checked={selected}
                        onChange={() =>
                          updateValue("packagePreference", option.value)
                        }
                        className="mt-1 size-4 accent-primary"
                      />
                      <span className="flex flex-col gap-1">
                        <span className="font-title text-title-md text-on-surface">
                          {option.value}
                        </span>
                        <span className="font-body text-body-sm text-on-surface-muted">
                          {option.description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <Textarea
              label="Preferências e detalhes do evento (opcional)"
              name="notes"
              value={values.notes}
              onChange={(event) =>
                updateValue("notes", event.target.value, "notes")
              }
              placeholder="Conte sobre o clima da celebração, referências visuais, quantidade de pessoas, horários..."
              hint="Essas informações ajudam a montar uma proposta mais precisa."
              error={errors.notes}
              maxLength={1900}
            />
          </div>
        ) : null}

        {step === 3 ? (
          <div className="flex flex-col gap-5">
            <Input
              label="Nome completo"
              name="clientName"
              value={values.clientName}
              onChange={(event) =>
                updateValue("clientName", event.target.value, "clientName")
              }
              autoComplete="name"
              placeholder="Como podemos te chamar?"
              error={errors.clientName}
              required
              maxLength={120}
            />
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Input
                label="E-mail"
                name="email"
                type="email"
                value={values.email}
                onChange={(event) =>
                  updateValue("email", event.target.value, "email")
                }
                onBlur={() => validateContactOnBlur("email")}
                autoComplete="email"
                placeholder="voce@email.com"
                error={errors.email}
                required
                maxLength={254}
              />
              <PhoneInput
                label="Telefone / WhatsApp"
                name="phone"
                value={values.phone}
                onValueChange={(value) => updateValue("phone", value, "phone")}
                onBlur={() => validateContactOnBlur("phone")}
                placeholder="(11) 91234-5678"
                hint="Com DDD."
                error={errors.phone}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-sm border border-border bg-surface p-4">
                <input
                  type="checkbox"
                  name="privacyConsent"
                  checked={values.privacyConsent}
                  onChange={(event) =>
                    updateValue(
                      "privacyConsent",
                      event.target.checked,
                      "privacyConsent",
                    )
                  }
                  aria-invalid={errors.privacyConsent ? true : undefined}
                  aria-describedby={
                    errors.privacyConsent ? "privacyConsent-error" : undefined
                  }
                  className="mt-0.5 size-5 shrink-0 accent-primary"
                />
                <span className="font-body text-body-md text-on-surface-muted">
                  Autorizo o contato do estúdio e o tratamento dos meus dados
                  para elaboração de orçamento e proposta comercial, conforme a
                  LGPD (Lei nº 13.709/2018).
                </span>
              </label>
              {errors.privacyConsent ? (
                <p
                  id="privacyConsent-error"
                  className="font-sans text-body-sm text-error"
                  role="alert"
                >
                  {errors.privacyConsent}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          {step > 0 ? (
            <Button
              variant="secondary"
              onClick={goBack}
              disabled={submitting}
            >
              Voltar
            </Button>
          ) : (
            <span />
          )}
          {step < 3 ? (
            <Button type="submit" className="sm:min-w-[160px]">
              Continuar
            </Button>
          ) : (
            <Button
              type="submit"
              size="lg"
              loading={submitting}
              className="sm:min-w-[220px]"
            >
              {submitting ? "Enviando solicitação..." : "Enviar solicitação"}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
