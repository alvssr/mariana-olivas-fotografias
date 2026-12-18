import { z } from "zod";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import {
  dateInputSchema,
  idSchema,
  idempotencyKeySchema,
  positiveCentsSchema,
} from "./common";

export const paymentMethodSchema = z.enum(PaymentMethod);
export const proposalStatusSchema = z.enum(ProposalStatus);

export const createProposalInputSchema = z.object({
  quoteRequestId: idSchema,
  title: z.string().trim().min(2).max(200),
  totalCents: positiveCentsSchema,
  depositCents: z.number().int().nonnegative(),
  expiresAt: dateInputSchema,
});

export type CreateProposalInput = z.infer<typeof createProposalInputSchema>;

export const createProposalOutputSchema = z.object({
  id: z.string(),
  quoteRequestId: z.string(),
  status: proposalStatusSchema,
  totalCents: z.number().int(),
  depositCents: z.number().int(),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});

export type CreateProposalOutput = z.infer<typeof createProposalOutputSchema>;

export const sendProposalInputSchema = z.object({ proposalId: idSchema });

export const sendProposalOutputSchema = z.object({
  id: z.string(),
  status: proposalStatusSchema,
  sentAt: z.iso.datetime().nullable(),
});

export type SendProposalOutput = z.infer<typeof sendProposalOutputSchema>;

export const getProposalInputSchema = z.object({
  id: idSchema,
});

export type GetProposalInput = z.infer<typeof getProposalInputSchema>;

export const proposalEventContextSchema = z.object({
  type: z.string(),
  date: z.iso.datetime(),
  location: z.string(),
  notes: z.string().nullable(),
});

export const getProposalOutputSchema = z.object({
  id: z.string(),
  quoteRequestId: z.string(),
  title: z.string(),
  status: proposalStatusSchema,
  totalCents: z.number().int(),
  depositCents: z.number().int(),
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
  acceptedAt: z.iso.datetime().nullable(),
  expired: z.boolean(),
  event: proposalEventContextSchema.nullable(),
});

export type GetProposalOutput = z.infer<typeof getProposalOutputSchema>;

export const acceptProposalInputSchema = z.object({
  proposalId: idSchema,
  paymentMethod: paymentMethodSchema,
  idempotencyKey: idempotencyKeySchema,
  customerEmail: z.email().optional(),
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
  duplicate: z.boolean(),
});

export type AcceptProposalOutput = z.infer<typeof acceptProposalOutputSchema>;
