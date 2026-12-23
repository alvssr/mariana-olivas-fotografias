import { z } from "zod";
import { downloadTokenSchema, idSchema } from "./common";
import { galleryPinSchema } from "./galleries";
import { purchasePublicPhotosInputSchema } from "./public-store";
import { createQuoteRequestInputSchema, quoteEmailSchema } from "./quotes";

const photoIds = purchasePublicPhotosInputSchema.shape.photoIds;
const expectedPrice = z.object({
  photoCount: z.number().int().nonnegative(),
  videoCount: z.number().int().nonnegative(),
  totalCents: z.number().int().nonnegative(),
});
const albumGroup = z.object({ albumId: idSchema, photoIds, expectedPrice });

/** Valida os dados do pagador na interface e antes de emitir a cobrança. */
export const cartCheckoutInputSchema = purchasePublicPhotosInputSchema
  .pick({ downloadToken: true, paymentMethod: true })
  .extend({
    clientName: createQuoteRequestInputSchema.shape.clientName,
    clientEmail: quoteEmailSchema.pipe(purchasePublicPhotosInputSchema.shape.clientEmail.unwrap()),
    phone: purchasePublicPhotosInputSchema.shape.phone.unwrap(),
    cpfCnpj: purchasePublicPhotosInputSchema.shape.cpfCnpj.unwrap(),
    groups: z.array(z.discriminatedUnion("kind", [
      albumGroup.extend({ kind: z.literal("PUBLIC_ALBUM") }),
      albumGroup.extend({ kind: z.literal("PRIVATE_EXTRA"), pin: galleryPinSchema }),
    ])).min(1).max(50),
  }).refine(({ groups }) =>
    new Set(groups.map(({ albumId }) => albumId)).size === groups.length &&
    groups.reduce((count, group) => count + group.photoIds.length, 0) <= 500,
  "Selecione até 500 mídias, agrupadas em até 50 álbuns distintos.");

const deliveryGroupSchema = z.object({
  albumId: idSchema,
  title: z.string(),
  kind: z.enum(["PUBLIC_ALBUM", "PRIVATE_EXTRA"]),
  photoCount: z.number().int().nonnegative(),
  videoCount: z.number().int().nonnegative(),
  publicPhotos: z.array(z.object({ photoId: idSchema, fileName: z.string() })),
  privateMedia: z.array(idSchema).optional(),
});

export const cartCheckoutOutputSchema = z.object({
  orderId: idSchema,
  groups: z.array(deliveryGroupSchema.extend({
    subtotalCents: z.number().int().nonnegative(),
    discountCents: z.number().int().nonnegative(),
    totalCents: z.number().int().nonnegative(),
  })),
  checkoutUrl: z.url({ protocol: /^https?$/ }).optional(),
  duplicate: z.boolean(),
});

export const cartOrderInputSchema = z.object({ downloadToken: downloadTokenSchema });

/** Mantém o comprovante fora da URL enviada ao servidor e dos cabeçalhos Referer. */
export function orderDeliveryPath(downloadToken: string): string {
  return `/entrega#${new URLSearchParams({ pedido: downloadToken })}`;
}
const cartReceiptSchema = cartCheckoutOutputSchema.extend({
  status: z.enum(["PENDING", "PAID", "UNAVAILABLE"]),
  canResend: z.boolean(),
  deliveryOnly: z.literal(false).optional(),
});

export const deliveryReceiptSchema = z.object({
  orderId: idSchema,
  groups: z.array(deliveryGroupSchema),
  status: z.literal("PAID"),
  canResend: z.literal(false),
  deliveryOnly: z.literal(true),
});

export const cartOrderOutputSchema = z.union([deliveryReceiptSchema, cartReceiptSchema]);

export type CartCheckoutOutput = z.infer<typeof cartCheckoutOutputSchema>;
export type CartOrderOutput = z.infer<typeof cartOrderOutputSchema>;
