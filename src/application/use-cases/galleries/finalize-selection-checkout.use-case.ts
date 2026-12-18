import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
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
import { IdempotencyConflictError, NotFoundError, PhotoReservationConflictError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkContext, UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";
import { matchesCheckoutOrder, runCheckout } from "../billing/run-checkout";

const SCOPE = "gallery-selection-checkout";

async function loadActiveGallery(tx: UnitOfWorkContext, galleryId: string, now: Date) {
  const gallery = await tx.galleries.findById(galleryId);
  if (!gallery) throw new NotFoundError("Galeria");
  gallery.assertNotExpired(now);
  return gallery;
}

async function loadSelection(tx: UnitOfWorkContext, galleryId: string, photoIds: readonly string[], now: Date) {
  // Serialize quota allocation for all keys of this gallery.
  if (!await tx.idempotency.tryLock("gallery-package-quota", galleryId)) throw new PhotoReservationConflictError();
  const gallery = await loadActiveGallery(tx, galleryId, now);
  if (!gallery.isPrivate || gallery.status !== GalleryStatus.DELIVERED) {
    throw new BusinessRuleError("Somente galerias privadas entregues permitem finalizar a seleção.");
  }
  const photos = await tx.galleries.findPhotosByGalleryId(gallery.id, photoIds);
  if (photos.length !== photoIds.length) throw new BusinessRuleError("Uma ou mais fotos não pertencem à galeria informada.");
  if (photos.some((photo) => photo.paid || photo.orderId)) throw new PhotoReservationConflictError();
  const remaining = Math.max(0, gallery.includedPhotos - await tx.galleries.countIncludedPhotos(gallery.id));
  const available = photos.filter((photo) => !photo.includedInPackage);
  return { gallery, remaining, available };
}

export interface FinalizeSelectionCheckoutDeps {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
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

    const clientEmail = input.clientEmail ? Email.create(input.clientEmail) : undefined;
    const result = await runCheckout<FinalizeSelectionCheckoutOutput>({
      ...this.deps,
      scope: SCOPE,
      key: input.idempotencyKey,
      phone: input.phone,
      cpfCnpj: input.cpfCnpj,
      request: [input.galleryId, [...input.photoIds].sort(), input.paymentMethod, clientEmail?.value, ...(input.phone || input.cpfCnpj ? [input.phone, input.cpfCnpj] : [])],
      parseOutput: (value) => finalizeSelectionCheckoutOutputSchema.parse(value),
      newTransactionId: () => idFactory("transaction"),
      beforeRetry: async (tx) => { await loadActiveGallery(tx, input.galleryId, now); },
      prepare: async (tx) => {
        const { gallery, remaining, available } = await loadSelection(tx, input.galleryId, input.photoIds, now);
        const includedIds = available.slice(0, remaining).map((photo) => photo.id);
        const extraIds = available.slice(remaining).map((photo) => photo.id);

        const breakdown = PricingCalculator.calculate({
          packagePrice: Money.zero(),
          includedPhotos: input.photoIds.length - extraIds.length,
          selectedPhotos: input.photoIds.length,
          extraPhotoUnitPrice: gallery.saleUnitPrice,
        });

        if (breakdown.extraPhotos > 0 && !gallery.saleUnitPrice.isPositive()) {
          throw new BusinessRuleError(
            "Preço da foto extra não configurado para a galeria.",
          );
        }

        if (!await tx.galleries.grantIncludedPhotos(gallery.id, includedIds)) {
          throw new PhotoReservationConflictError();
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
          return { output: free };
        }

        if (!input.phone || !input.cpfCnpj) {
          throw new BusinessRuleError("Informe telefone e CPF ou CNPJ do pagador para a cobrança.");
        }
        const orderId = idFactory("order");
        const order = Order.create({
          id: orderId,
          type: OrderType.EXTRA_PHOTOS,
          galleryId: gallery.id,
          photoIds: extraIds,
          items: [
            OrderItem.create({
              id: idFactory("item"),
              description: `Fotos extras — ${gallery.title}`,
              unitPrice: gallery.saleUnitPrice,
              quantity: breakdown.extraPhotos,
            }),
          ],
          clientEmail,
          createdAt: now,
        });
        order.requestPayment(input.paymentMethod);
        return {
          order,
          description: `Fotos extras da galeria ${gallery.id}`,
          details: {
            galleryId: gallery.id,
            selectedPhotos: breakdown.selectedPhotos,
            includedPhotos: breakdown.includedPhotos,
            extraPhotos: breakdown.extraPhotos,
            amountCents: breakdown.extraPhotosTotal.toCents(),
            requiresPayment: true,
            orderId,
          },
        };
      },
      afterReservation: async (tx, order) => {
        if (!await tx.galleries.reservePhotos(input.galleryId, order.photoIds, order.id)) {
          throw new PhotoReservationConflictError();
        }
      },
      afterChargeRejected: (tx, order) => tx.galleries.releaseOrderPhotos(order.id),
      beforeFinish: (tx, order) => tx.galleries.markPhotosSelected(input.galleryId, order.photoIds),
      beforeReplay: async (tx, output) => {
        if (output.requiresPayment) return;
        const { gallery, remaining, available } = await loadSelection(tx, input.galleryId, input.photoIds, now);
        if (available.length > remaining ||
          !await tx.galleries.grantIncludedPhotos(gallery.id, available.map((photo) => photo.id))) {
          throw new PhotoReservationConflictError();
        }
      },
      replayLegacy: async (tx, value) => {
        const output = finalizeSelectionCheckoutOutputSchema.parse(value);
        if (output.galleryId !== input.galleryId || output.selectedPhotos !== input.photoIds.length) {
          throw new IdempotencyConflictError();
        }
        if (output.orderId) {
          const order = await tx.orders.findById(output.orderId);
          if (!order || !matchesCheckoutOrder(order, input.galleryId, input.photoIds) ||
            order.paymentMethod !== input.paymentMethod || order.clientEmail?.value !== clientEmail?.value) {
            throw new IdempotencyConflictError();
          }
        }
        return output;
      },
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
