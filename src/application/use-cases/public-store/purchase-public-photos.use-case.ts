import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { Money } from "@/domain/value-objects/money";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderType } from "@/domain/enums/order-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import { Phone } from "@/domain/value-objects/phone";
import {
  purchasePublicPhotosInputSchema,
  purchasePublicPhotosOutputSchema,
  type PurchasePublicPhotosOutput,
} from "@/application/dtos/public-store";
import { IdempotencyConflictError, NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkContext, UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";
import { matchesCheckoutOrder, readCheckoutPayment, runCheckout } from "../billing/run-checkout";
import { loadPurchasablePublicPhotos } from "./load-purchasable-public-photos";

const SCOPE = "public-store-checkout";

export interface PurchasePublicPhotosDeps {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

export class PurchasePublicPhotosUseCase {
  constructor(private readonly deps: PurchasePublicPhotosDeps) {}

  async execute(rawInput: unknown): Promise<PurchasePublicPhotosOutput> {
    const input = purchasePublicPhotosInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const idFactory = this.deps.idFactory ?? generateId;

    const clientEmail = input.clientEmail ? Email.create(input.clientEmail) : undefined;
    const loadActiveGallery = async (tx: UnitOfWorkContext) => {
      const gallery = await tx.galleries.findById(input.galleryId, "for-purchase");
      if (!gallery) throw new NotFoundError("Galeria");
      gallery.assertNotExpired(now);
      return gallery;
    };
    const result = await runCheckout<PurchasePublicPhotosOutput>({
      ...this.deps,
      scope: SCOPE,
      key: input.idempotencyKey,
      exclusiveResource: input.downloadToken,
      phone: input.phone,
      cpfCnpj: input.cpfCnpj,
      request: [input.galleryId, [...input.photoIds].sort(), input.paymentMethod, clientEmail?.value, input.downloadToken, ...(input.phone || input.cpfCnpj ? [input.phone, input.cpfCnpj] : [])],
      parseOutput: (value) => purchasePublicPhotosOutputSchema.parse(value),
      newTransactionId: () => idFactory("transaction"),
      beforeRetry: async (tx) => { await loadActiveGallery(tx); },
      beforeChargeRetry: async (tx) => {
        await loadPurchasablePublicPhotos(tx.galleries, input.galleryId, input.photoIds);
      },
      prepare: async (tx) => {
        const gallery = await loadActiveGallery(tx);
        if (gallery.type !== GalleryType.PUBLIC_EVENT) {
          throw new BusinessRuleError("Galeria não é uma loja pública.");
        }
        if (gallery.status !== GalleryStatus.DELIVERED) {
          throw new BusinessRuleError(
            "O álbum estará disponível para compra quando for liberado para entrega.",
          );
        }
        if (!gallery.saleUnitPrice.isPositive()) {
          throw new BusinessRuleError(
            "Preço unitário da foto não configurado para a galeria.",
          );
        }

        const photos = await loadPurchasablePublicPhotos(tx.galleries, gallery.id, input.photoIds);

        const price = gallery.priceSelection(photos.length);
        const unitPrice = Money.fromCents(price.photoUnitPriceCents);
        const amount = unitPrice.multiply(photos.length);
        if (!input.phone || !input.cpfCnpj) {
          throw new BusinessRuleError("Informe telefone e CPF ou CNPJ do pagador para a cobrança.");
        }
        const orderId = idFactory("order");
        const order = Order.create({
          id: orderId,
          type: OrderType.ALBUM,
          galleryId: gallery.id,
          discount: Money.fromCents(price.discountCents),
          photoIds: photos.map((photo) => photo.id),
          items: [
            OrderItem.create({
              id: idFactory("item"),
              description: `Fotos do álbum — ${gallery.title}`,
              unitPrice,
              quantity: photos.length,
            }),
          ],
          clientEmail,
          clientPhone: clientEmail ? Phone.create(input.phone) : undefined,
          createdAt: now,
        });
        order.requestPayment(input.paymentMethod);
        return {
          order,
          description: `Compra de fotos da galeria ${gallery.id}`,
          details: { galleryId: gallery.id, photoCount: photos.length, amountCents: amount.toCents() },
        };
      },
      afterReservation: async (tx, order) => {
        const existing = await tx.orders.findByDownloadToken(input.downloadToken);
        if (existing && existing.id !== order.id) throw new IdempotencyConflictError();
        await tx.orders.setDownloadToken(order.id, input.downloadToken);
      },
      replayLegacy: async (tx, value) => {
        const cached = value as { orderId?: unknown };
        const order = await tx.orders.findByDownloadToken(input.downloadToken);
        if (!order || order.type !== OrderType.ALBUM || order.id !== cached.orderId ||
          !matchesCheckoutOrder(order, input.galleryId, input.photoIds) ||
          order.paymentMethod !== input.paymentMethod || order.clientEmail?.value !== clientEmail?.value) {
          throw new IdempotencyConflictError();
        }
        return purchasePublicPhotosOutputSchema.parse(value);
      },
    });

    this.deps.logger.info(
      "public-store.purchase.created",
      sanitizeLogContext({
        galleryId: result.galleryId,
        photoCount: result.photoCount,
      }),
    );

    const payment = await readCheckoutPayment(this.deps.payments, result.externalId, input.paymentMethod);
    return purchasePublicPhotosOutputSchema.parse({ ...result, payment });
  }
}
