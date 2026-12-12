import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { Transaction } from "@/domain/entities/transaction";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { OrderType } from "@/domain/enums/order-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { PricingCalculator } from "@/domain/services/pricing-calculator";
import { Email } from "@/domain/value-objects/email";
import { Money } from "@/domain/value-objects/money";
import {
  finalizeSelectionCheckoutInputSchema,
  finalizeSelectionCheckoutOutputSchema,
  type FinalizeSelectionCheckoutOutput,
} from "@/application/dtos/galleries";
import { NotFoundError } from "@/application/errors/application-error";
import type { IdempotencyStorePort } from "@/application/ports/idempotency-store.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";

const SCOPE = "gallery-selection-checkout";

export interface FinalizeSelectionCheckoutDeps {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  idempotency: IdempotencyStorePort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

export class FinalizeSelectionCheckoutUseCase {
  constructor(private readonly deps: FinalizeSelectionCheckoutDeps) {}

  async execute(rawInput: unknown): Promise<FinalizeSelectionCheckoutOutput> {
    const input = finalizeSelectionCheckoutInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const idFactory = this.deps.idFactory ?? generateId;

    const cached =
      await this.deps.idempotency.get<FinalizeSelectionCheckoutOutput>(
        SCOPE,
        input.idempotencyKey,
      );
    if (cached) {
      return finalizeSelectionCheckoutOutputSchema.parse({
        ...cached,
        duplicate: true,
      });
    }

    const result = await this.deps.unitOfWork.run(async (tx) => {
      const gallery = await tx.galleries.findById(input.galleryId);
      if (!gallery) {
        throw new NotFoundError("Galeria");
      }
      if (gallery.status !== GalleryStatus.DELIVERED) {
        throw new BusinessRuleError(
          "Somente galerias entregues permitem finalizar a seleção.",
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
        throw new BusinessRuleError("Há fotos já adquiridas nesta seleção.");
      }

      photos.forEach((photo) => photo.select());
      await tx.galleries.savePhotos(photos);

      const breakdown = PricingCalculator.calculate({
        packagePrice: Money.zero(),
        includedPhotos: gallery.includedPhotos,
        selectedPhotos: photos.length,
        extraPhotoUnitPrice: gallery.extraPhotoUnitPrice,
      });

      if (breakdown.extraPhotos > 0 && !gallery.extraPhotoUnitPrice.isPositive()) {
        throw new BusinessRuleError(
          "Preço da foto extra não configurado para a galeria.",
        );
      }

      if (breakdown.extraPhotos === 0) {
        const free = finalizeSelectionCheckoutOutputSchema.parse({
          galleryId: gallery.id,
          selectedPhotos: breakdown.selectedPhotos,
          includedPhotos: breakdown.includedPhotos,
          extraPhotos: 0,
          amountCents: 0,
          requiresPayment: false,
          orderId: null,
          transactionId: null,
          externalId: null,
          duplicate: false,
        });
        await this.deps.idempotency.set(SCOPE, input.idempotencyKey, free);
        return free;
      }

      const orderId = idFactory("order");
      const order = Order.create({
        id: orderId,
        type: OrderType.EXTRA_PHOTOS,
        galleryId: gallery.id,
        photoIds: photos.map((photo) => photo.id),
        items: [
          OrderItem.create({
            id: idFactory("item"),
            description: `Fotos extras — ${gallery.title}`,
            unitPrice: gallery.extraPhotoUnitPrice,
            quantity: breakdown.extraPhotos,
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
        amountCents: breakdown.extraPhotosTotal.toCents(),
        method: input.paymentMethod,
        description: `Fotos extras da galeria ${gallery.id}`,
        customerEmail: input.clientEmail,
        idempotencyKey: input.idempotencyKey,
      });

      const transaction = Transaction.create({
        id: idFactory("transaction"),
        orderId,
        amount: breakdown.extraPhotosTotal,
        method: input.paymentMethod,
        externalId: charge.externalId,
        createdAt: now,
      });
      await tx.transactions.save(transaction);

      const output = finalizeSelectionCheckoutOutputSchema.parse({
        galleryId: gallery.id,
        selectedPhotos: breakdown.selectedPhotos,
        includedPhotos: breakdown.includedPhotos,
        extraPhotos: breakdown.extraPhotos,
        amountCents: breakdown.extraPhotosTotal.toCents(),
        requiresPayment: true,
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
      "gallery.selection.finalized",
      sanitizeLogContext({
        galleryId: result.galleryId,
        orderId: result.orderId,
        extraPhotos: result.extraPhotos,
      }),
    );

    return result;
  }
}
