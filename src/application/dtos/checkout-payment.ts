import { z } from "zod";

export const checkoutMethodSchema = z.enum(["PIX", "CREDIT_CARD", "BOLETO"]);
export const checkoutMethods = checkoutMethodSchema.options;
export type CheckoutMethod = z.infer<typeof checkoutMethodSchema>;
const installmentCount = z.number().int().min(1).max(12);
const priceCents = z.number().int().positive().max(1_000_000_000);

export const installmentQuoteInputSchema = z.strictObject({ baseCents: priceCents, installments: installmentCount.min(2) });
export const installmentQuoteOutputSchema = installmentQuoteInputSchema.extend({ totalCents: priceCents });

export const payerDocumentSchema = z.string().regex(/^(?:\d{11}|\d{14})$/);
export const cardCheckoutSchema = z.strictObject({
  holderName: z.string().trim().min(2).max(120),
  number: z.string().regex(/^\d{13,19}$/),
  expiryMonth: z.string().regex(/^(?:0[1-9]|1[0-2])$/),
  expiryYear: z.string().regex(/^20\d{2}$/),
  ccv: z.string().regex(/^\d{3,4}$/),
  postalCode: z.string().regex(/^\d{8}$/),
  addressNumber: z.string().trim().min(1).max(20),
  installments: installmentCount,
  installmentTotalCents: priceCents.optional(),
}).refine(({ expiryYear, expiryMonth }) => {
  const now = new Date();
  return Number(expiryYear) * 12 + Number(expiryMonth) > now.getUTCFullYear() * 12 + now.getUTCMonth();
}, { path: ["expiryMonth"], message: "Validade do cartão vencida." })
  .refine((card) => (card.installments > 1) === (card.installmentTotalCents !== undefined), {
    path: ["installments"], message: "Confira o total do parcelamento.",
  });

export type CardCheckout = z.infer<typeof cardCheckoutSchema>;

export function matchesCheckoutMethod(input: { paymentMethod: string; card?: CardCheckout }) {
  return (input.paymentMethod === "CREDIT_CARD") === Boolean(input.card);
}

/** Only these provider fields can reach the checkout UI. */
export const checkoutPaymentSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("PIX"),
    encodedImage: z.string().min(1).max(250_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
    payload: z.string().min(1).max(4096),
    expirationDate: z.iso.datetime({ offset: true }),
  }),
  z.object({
    method: z.literal("BOLETO"),
    identificationField: z.string().regex(/^\d{47,48}$/),
    barCode: z.string().regex(/^\d{44}$/),
    dueDate: z.iso.date(),
    bankSlipUrl: z.url({ protocol: /^https$/, hostname: /(^|\.)asaas\.com$/ }).optional(),
  }),
]);

export type CheckoutPayment = z.infer<typeof checkoutPaymentSchema>;
export const paymentStatusSchema = z.enum(["PENDING", "PAID", "UNAVAILABLE"]);
