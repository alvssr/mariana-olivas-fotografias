import { z } from "zod";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { PROPOSAL_PLAN_LIMITS } from "@/domain/value-objects/proposal-plan";
import { cardCheckoutSchema, checkoutMethodSchema, checkoutPaymentSchema, matchesCheckoutMethod, payerDocumentSchema, paymentStatusSchema } from "./checkout-payment";
import { quotePhoneSchema } from "./quotes";
import {
  centsSchema,
  dateInputSchema,
  eventTimeSchema,
  idSchema,
  idempotencyKeySchema,
  positiveCentsSchema,
} from "./common";

export const paymentMethodSchema = z.enum(PaymentMethod);
export const proposalStatusSchema = z.enum(ProposalStatus);
export const CONTRACT_CLAUSES_LIMIT = 12000;
export const saveContractSchema = z.strictObject({
  proposalId: idSchema,
  clauses: z.string().trim().min(1).max(CONTRACT_CLAUSES_LIMIT),
});

const deadlineDaysSchema = z.coerce.number().int().min(0).max(PROPOSAL_PLAN_LIMITS.deadlineDays);
const durationMinutesSchema = z.coerce.number().int().min(0).max(PROPOSAL_PLAN_LIMITS.durationMinutes);
const includedPhotosSchema = z.coerce.number().int().min(0).max(PROPOSAL_PLAN_LIMITS.includedPhotos);

const businessDaysSchema = z.number().int().min(0).max(PROPOSAL_PLAN_LIMITS.deadlineDays);
export const proposalServiceDetailsSchema = z.object({
  eventLocation: z.string().trim().min(2, "Informe o local do evento.").max(400),
  eventTime: eventTimeSchema.nullable(),
  introduction: z.string().trim().max(2000).default(""),
  includedScope: z.string().trim().max(2000),
  excludedScope: z.string().trim().max(2000),
  previewBusinessDays: businessDaysSchema.nullable(),
  finalDeliveryBusinessDays: businessDaysSchema.nullable(),
  includesRaw: z.boolean().optional(),
  balanceTerms: z.string().trim().min(1, "Informe a condição do saldo restante.").max(1000),
  reschedulingTerms: z.string().trim().max(2000),
  usageTerms: z.string().trim().max(2000),
});

const proposalServiceFields = {
  serviceDetails: proposalServiceDetailsSchema.optional(),
  extraHourPriceCents: centsSchema.nullable().optional(),
};

const proposalServiceOutputFields = {
  serviceDetails: proposalServiceDetailsSchema.nullish(),
  extraHourPriceCents: centsSchema.nullish(),
};

export const proposalItemInputSchema = z.object({
  description: z.string().trim().min(2, "Descrição do item muito curta.").max(200),
  quantity: z.coerce.number().int().min(1, "Quantidade mínima é 1.").max(10000),
  unitPriceCents: centsSchema,
});

export type ProposalItemInput = z.infer<typeof proposalItemInputSchema>;

export const proposalItemOutputSchema = z.object({
  description: z.string(),
  quantity: z.number().int().positive(),
  unitPriceCents: z.number().int().nonnegative(),
  subtotalCents: z.number().int().nonnegative(),
});

export type ProposalItemOutput = z.infer<typeof proposalItemOutputSchema>;

export const createProposalInputSchema = z
  .object({
    quoteRequestId: idSchema,
    title: z.string().trim().min(2).max(200),
    totalCents: positiveCentsSchema.optional(),
    depositCents: z.number().int().nonnegative().default(0),
    expiresAt: dateInputSchema,
    items: z.array(proposalItemInputSchema).max(50).default([]),
    discountCents: centsSchema.default(0),
    paymentTerms: z.string().trim().max(1000).default(""),
    deadlineDays: deadlineDaysSchema.default(0),
    serviceType: z.string().trim().max(120).default(""),
    durationMinutes: durationMinutesSchema.default(0),
    includedPhotos: includedPhotosSchema.default(0),
    extraPhotoPriceCents: centsSchema.default(0),
    travelFeeCents: centsSchema.default(0),
    scopeNotes: z.string().trim().max(2000).default(""),
    paymentCondition: z.string().trim().max(200).default(""),
    ...proposalServiceFields,
  })
  .refine((value) => value.items.length > 0 || value.totalCents !== undefined, {
    message: "Informe ao menos um item ou o valor total.",
    path: ["totalCents"],
  })
  .refine(
    (value) =>
      value.items.length > 0 ||
      value.discountCents === 0,
    { message: "Desconto exige itens na proposta.", path: ["discountCents"] },
  );

export type CreateProposalInput = z.infer<typeof createProposalInputSchema>;

export const createProposalOutputSchema = z.object({
  id: z.string(),
  quoteRequestId: z.string(),
  publicCode: z.string(),
  title: z.string(),
  status: proposalStatusSchema,
  items: z.array(proposalItemOutputSchema),
  subtotalCents: z.number().int().nonnegative(),
  discountCents: z.number().int().nonnegative(),
  totalCents: z.number().int(),
  depositCents: z.number().int(),
  paymentTerms: z.string(),
  deadlineDays: z.number().int().nonnegative(),
  serviceType: z.string(),
  durationMinutes: z.number().int().nonnegative(),
  includedPhotos: z.number().int().nonnegative(),
  extraPhotoPriceCents: z.number().int().nonnegative(),
  travelFeeCents: z.number().int().nonnegative(),
  scopeNotes: z.string(),
  paymentCondition: z.string(),
  ...proposalServiceOutputFields,
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  /** PIN em claro retornado apenas na criação administrativa (o banco guarda só o hash). */
  pin: z.string().nullable().default(null),
});

export type CreateProposalOutput = z.infer<typeof createProposalOutputSchema>;

export const updateProposalInputSchema = z
  .object({
    proposalId: idSchema,
    title: z.string().trim().min(2).max(200).optional(),
    items: z.array(proposalItemInputSchema).max(50).optional(),
    discountCents: centsSchema.optional(),
    totalCents: positiveCentsSchema.optional(),
    depositCents: z.number().int().nonnegative().optional(),
    paymentTerms: z.string().trim().max(1000).optional(),
    deadlineDays: deadlineDaysSchema.optional(),
    serviceType: z.string().trim().max(120).optional(),
    durationMinutes: durationMinutesSchema.optional(),
    includedPhotos: includedPhotosSchema.optional(),
    extraPhotoPriceCents: centsSchema.optional(),
    travelFeeCents: centsSchema.optional(),
    scopeNotes: z.string().trim().max(2000).optional(),
    paymentCondition: z.string().trim().max(200).optional(),
    expiresAt: dateInputSchema.optional(),
    ...proposalServiceFields,
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.items !== undefined ||
      value.discountCents !== undefined ||
      value.totalCents !== undefined ||
      value.depositCents !== undefined ||
      value.paymentTerms !== undefined ||
      value.deadlineDays !== undefined ||
      value.serviceType !== undefined ||
      value.durationMinutes !== undefined ||
      value.includedPhotos !== undefined ||
      value.extraPhotoPriceCents !== undefined ||
      value.travelFeeCents !== undefined ||
      value.scopeNotes !== undefined ||
      value.paymentCondition !== undefined ||
      value.serviceDetails !== undefined ||
      value.extraHourPriceCents !== undefined ||
      value.expiresAt !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdateProposalInput = z.infer<typeof updateProposalInputSchema>;

export const sendProposalInputSchema = z.object({
  proposalId: idSchema,
  issuePin: z.boolean().default(false),
});

export const sendProposalOutputSchema = z.object({
  id: z.string(),
  status: proposalStatusSchema,
  sentAt: z.iso.datetime().nullable(),
  pin: z.string().nullable(),
});

export type SendProposalOutput = z.infer<typeof sendProposalOutputSchema>;

export const getProposalInputSchema = z.object({
  id: idSchema,
});

export type GetProposalInput = z.infer<typeof getProposalInputSchema>;

const proposalLookupCodeSchema = z
  .string()
  .trim()
  .min(1, "Informe o código alfanumérico recebido do estúdio.")
  .max(128, "Código inválido. Use letras, números, hífen ou sublinhado.")
  .regex(
    /^[a-z0-9_-]+$/i,
    "Código inválido. Use letras, números, hífen ou sublinhado.",
  );

export const proposalAccessPinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-HJ-NP-Z2-9]{6}$/,
    "PIN inválido. Informe os 6 caracteres recebidos do estúdio.",
  );

/** Consulta pública de proposta: PIN é opcional para propostas legadas sem exigência. */
export const proposalLookupInputSchema = z.object({
  code: proposalLookupCodeSchema,
  pin: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    proposalAccessPinSchema.optional(),
  ),
});

export type ProposalLookupInput = z.infer<typeof proposalLookupInputSchema>;

export const proposalEventContextSchema = z.object({
  type: z.string(),
  date: z.iso.datetime(),
  location: z.string(),
  notes: z.string().nullable(),
});

export const getProposalOutputSchema = z.object({
  id: z.string(),
  publicCode: z.string(),
  title: z.string(),
  status: proposalStatusSchema,
  items: z.array(proposalItemOutputSchema),
  subtotalCents: z.number().int().nonnegative(),
  discountCents: z.number().int().nonnegative(),
  totalCents: z.number().int(),
  depositCents: z.number().int(),
  paymentTerms: z.string(),
  deadlineDays: z.number().int().nonnegative(),
  serviceType: z.string(),
  durationMinutes: z.number().int().nonnegative(),
  includedPhotos: z.number().int().nonnegative(),
  extraPhotoPriceCents: z.number().int().nonnegative(),
  travelFeeCents: z.number().int().nonnegative(),
  scopeNotes: z.string(),
  paymentCondition: z.string(),
  ...proposalServiceOutputFields,
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  acceptedAt: z.iso.datetime().nullable(),
  expired: z.boolean(),
  counterProposalMessage: z.string().nullable(),
  counterProposedAt: z.iso.datetime().nullable(),
  event: proposalEventContextSchema.nullable(),
});

export type GetProposalOutput = z.infer<typeof getProposalOutputSchema>;

export const counterProposalInputSchema = z.object({
  publicCode: idSchema,
  message: z
    .string()
    .trim()
    .min(10, "Descreva o ajuste desejado com pelo menos 10 caracteres.")
    .max(2000),
});

export type CounterProposalInput = z.infer<typeof counterProposalInputSchema>;

export const counterProposalOutputSchema = z.object({
  proposalId: z.string(),
  status: proposalStatusSchema,
  message: z.string(),
  counterProposedAt: z.iso.datetime(),
});

export type CounterProposalOutput = z.infer<
  typeof counterProposalOutputSchema
>;

export const acceptProposalInputSchema = z.strictObject({
  proposalId: idSchema,
  paymentMethod: checkoutMethodSchema,
  idempotencyKey: idempotencyKeySchema,
  customerEmail: z.email().optional(),
  customerName: z.string().trim().min(2).max(120).optional(),
  phone: quotePhoneSchema.optional(),
  cpfCnpj: payerDocumentSchema.optional(),
  card: cardCheckoutSchema.optional(),
}).refine(matchesCheckoutMethod, { path: ["card"], message: "Confira os dados do cartão." })
  .refine((input) => input.paymentMethod === "PIX"
    ? Boolean(input.customerName) === Boolean(input.cpfCnpj)
    : Boolean(input.customerEmail && input.customerName && input.phone && input.cpfCnpj),
  { path: ["cpfCnpj"], message: "Informe os dados do pagador." });

export const proposalDepositInputSchema = z.strictObject({ proposalId: idSchema, includePayment: z.boolean().optional() });
export const proposalDepositOutputSchema = z.object({
  status: paymentStatusSchema,
  payment: checkoutPaymentSchema.optional(),
});

export type AcceptProposalInput = z.infer<typeof acceptProposalInputSchema>;

export const acceptProposalOutputSchema = z.object({
  proposalId: z.string(),
  proposalStatus: proposalStatusSchema,
  orderId: z.string(),
  transactionId: z.string(),
  externalId: z.string(),
  amountCents: z.number().int(),
  checkoutUrl: z.string().optional(),
  payment: checkoutPaymentSchema.optional(),
  installmentFeeCents: z.number().int().nonnegative().optional(),
  duplicate: z.boolean(),
});

export type AcceptProposalOutput = z.infer<typeof acceptProposalOutputSchema>;

export const declineProposalInputSchema = z.object({
  proposalId: idSchema,
});

export type DeclineProposalInput = z.infer<typeof declineProposalInputSchema>;

export const declineProposalOutputSchema = z.object({
  proposalId: z.string(),
  status: proposalStatusSchema,
  declinedAt: z.iso.datetime(),
});

export type DeclineProposalOutput = z.infer<typeof declineProposalOutputSchema>;

// ---------------------------------------------------------------------------
// CRM (admin)
// ---------------------------------------------------------------------------

export const adminProposalSchema = z.object({
  id: z.string(),
  quoteRequestId: z.string(),
  publicCode: z.string(),
  title: z.string(),
  status: proposalStatusSchema,
  items: z.array(proposalItemOutputSchema),
  subtotalCents: z.number().int().nonnegative(),
  discountCents: z.number().int().nonnegative(),
  totalCents: z.number().int(),
  depositCents: z.number().int(),
  paymentTerms: z.string(),
  deadlineDays: z.number().int().nonnegative(),
  serviceType: z.string(),
  durationMinutes: z.number().int().nonnegative(),
  includedPhotos: z.number().int().nonnegative(),
  extraPhotoPriceCents: z.number().int().nonnegative(),
  travelFeeCents: z.number().int().nonnegative(),
  scopeNotes: z.string(),
  paymentCondition: z.string(),
  ...proposalServiceOutputFields,
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  sentAt: z.iso.datetime().nullable(),
  acceptedAt: z.iso.datetime().nullable(),
  declinedAt: z.iso.datetime().nullable(),
  counterProposalMessage: z.string().nullable(),
  counterProposedAt: z.iso.datetime().nullable(),
});

export type AdminProposal = z.infer<typeof adminProposalSchema>;

export const crmProposalMetricsSchema = z.object({
  totalProposals: z.number().int().nonnegative(),
  openCount: z.number().int().nonnegative(),
  openValueCents: z.number().int().nonnegative(),
  acceptedCount: z.number().int().nonnegative(),
  closedRevenueCents: z.number().int().nonnegative(),
  averageTicketCents: z.number().int().nonnegative(),
  conversionRatePct: z.number().int().min(0).max(100),
  byStatus: z.array(
    z.object({
      status: proposalStatusSchema,
      count: z.number().int().nonnegative(),
      totalCents: z.number().int().nonnegative(),
    }),
  ),
});

export type CrmProposalMetrics = z.infer<typeof crmProposalMetricsSchema>;

export const listAdminProposalsOutputSchema = z.object({
  items: z.array(adminProposalSchema),
  metrics: crmProposalMetricsSchema,
});

export type ListAdminProposalsOutput = z.infer<
  typeof listAdminProposalsOutputSchema
>;
