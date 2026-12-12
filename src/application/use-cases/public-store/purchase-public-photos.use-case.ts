import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { Transaction } from "@/domain/entities/transaction";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderType } from "@/domain/enums/order-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import {
  purchasePublicPhotosInputSchema,
  purchasePublicPhotosOutputSchema,
  type PurchasePublicPhotosOutput,
} from "@/application/dtos/public-store";
import { NotFoundError } from "@/application/errors/application-error";
import type { IdempotencyStorePort } from "@/application/ports/idempotency-store.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";

const SCOPE = "public-store-checkout";
const PUBLISHED_STATUSES: readonly GalleryStatus[] = [
  GalleryStatus.READY,
  GalleryStatus.DELIVERED,
];

export interface PurchasePublicPhotosDeps {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  idempotency: IdempotencyStorePort;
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

    const cached = await this.deps.idempotency.get<PurchasePublicPhotosOutput>(
      SCOPE,
      input.idempotencyKey,
    );
    if (cached) {
      return purchasePublicPhotosOutputSchema.parse({
        ...cached,
        duplicate: true,
      });
    }

    const result = await this.deps.unitOfWork.run(async (tx) => {
      const gallery = await tx.galleries.findById(input.galleryId);
      if (!gallery) {
        throw new NotFoundError("Galeria");
      }
      if (gallery.type !== GalleryType.PUBLIC_EVENT) {
        throw new BusinessRuleError("Galeria não é uma loja pública.");
      }
      if (!PUBLISHED_STATUSES.includes(gallery.status)) {
        throw new BusinessRuleError(
          "Galeria pública ainda não está disponível.",
        );
      }
      if (!gallery.extraPhotoUnitPrice.isPositive()) {
        throw new BusinessRuleError(
          "Preço unitário da foto não configurado para a galeria.",
        );
      }

      const photos = await tx.galleries.findPhotosByGalleryId(
        gallery.id,
        input.photoIds,
      );
      if (photos.length !== input.photoIds.length) {
        throw new BusinessRuleError(
          "Uma ou mais fotos não pertencem à galeria informada.",
        );
      }
      if (photos.some((photo) => photo.paid)) {
        throw new BusinessRuleError("Há fotos já adquiridas nesta compra.");
      }

      photos.forEach((photo) => photo.select());
      await tx.galleries.savePhotos(photos);

      const amount = gallery.extraPhotoUnitPrice.multiply(photos.length);
      const orderId = idFactory("order");
      const order = Order.create({
        id: orderId,
        type: OrderType.ALBUM,
        galleryId: gallery.id,
        photoIds: photos.map((photo) => photo.id),
        items: [
          OrderItem.create({
            id: idFactory("item"),
            description: `Fotos do álbum — ${gallery.title}`,
            unitPrice: gallery.extraPhotoUnitPrice,
            quantity: photos.length,
          }),
        ],
        clientEmail: input.clientEmail
          ? Email.create(input.clientEmail)
          : undefined,
        createdAt: now,
      });
      order.requestPayment(input.paymentMethod);
      await tx.orders.save(order);

      const charge = await this.deps.payments.createCharge({
        orderId,
        amountCents: amount.toCents(),
        method: input.paymentMethod,
        description: `Compra de fotos da galeria ${gallery.id}`,
        customerEmail: input.clientEmail,
        idempotencyKey: input.idempotencyKey,
      });

      const transaction = Transaction.create({
        id: idFactory("transaction"),
        orderId,
        amount,
        method: input.paymentMethod,
        externalId: charge.externalId,
        createdAt: now,
      });
      await tx.transactions.save(transaction);

      const output = purchasePublicPhotosOutputSchema.parse({
        galleryId: gallery.id,
        photoCount: photos.length,
        amountCents: amount.toCents(),
        orderId,
        transactionId: transaction.id,
        externalId: charge.externalId,
        checkoutUrl: charge.checkoutUrl,
        duplicate: false,
      });
      await this.deps.idempotency.set(SCOPE, input.idempotencyKey, output);
      return output;
    });

    this.deps.logger.info(
      "public-store.purchase.created",
      sanitizeLogContext({
        galleryId: result.galleryId,
        orderId: result.orderId,
        photoCount: result.photoCount,
      }),
    );

    return result;
  }
}
