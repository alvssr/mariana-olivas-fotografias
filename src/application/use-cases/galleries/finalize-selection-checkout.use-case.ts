import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { OrderType } from "@/domain/enums/order-type";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import { Money } from "@/domain/value-objects/money";
import { Phone } from "@/domain/value-objects/phone";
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
import { matchesCheckoutOrder, readCheckoutPayment, runCheckout } from "../billing/run-checkout";

const SCOPE = "gallery-selection-checkout";

async function loadActiveGallery(tx: UnitOfWorkContext, galleryId: string, now: Date) {
  const gallery = await tx.galleries.findById(galleryId, "for-purchase");
  if (!gallery) throw new NotFoundError("Galeria");
  gallery.assertNotExpired(now);
  return gallery;
}

/** Aloca a cota atual sob lock, tanto no checkout avulso quanto no carrinho. */
export async function loadSelection(tx: UnitOfWorkContext, galleryId: string, photoIds: readonly string[], now: Date) {
  // Serialize quota allocation for every media ID in the private gallery.
  if (!await tx.idempotency.tryLock("gallery-package-quota", galleryId)) throw new PhotoReservationConflictError();
  const gallery = await loadActiveGallery(tx, galleryId, now);
  if (!gallery.isPrivate || gallery.status !== GalleryStatus.DELIVERED) {
    throw new BusinessRuleError("Somente galerias privadas entregues permitem finalizar a seleção.");
  }
  const media = await tx.galleries.findPhotosByGalleryId(gallery.id, photoIds);
  if (media.length !== photoIds.length) throw new BusinessRuleError("Uma ou mais mídias não pertencem à galeria informada.");
  const available = media.filter((item) => !item.paid && !item.includedInPackage);
  if (available.some((item) => item.orderId)) throw new PhotoReservationConflictError();
  const remainingPhotos = Math.max(0, gallery.includedPhotos - await tx.galleries.countIncludedPhotos(gallery.id));
  const remainingVideos = Math.max(0, gallery.includedVideos - await tx.galleries.countIncludedVideos(gallery.id));
  const photos = available.filter((item) => item.mediaType === GalleryMediaType.PHOTO);
  const videos = available.filter((item) => item.mediaType === GalleryMediaType.VIDEO);
  const includedPhotoIds = photos.slice(0, remainingPhotos).map((item) => item.id);
  const includedVideoIds = videos.slice(0, remainingVideos).map((item) => item.id);
  const includedIds = new Set([...includedPhotoIds, ...includedVideoIds]);
  return {
    gallery,
    remainingPhotos,
    remainingVideos,
    available,
    photos,
    videos,
    includedPhotoIds,
    includedVideoIds,
    extraPhotoIds: photos.slice(remainingPhotos).map((item) => item.id),
    extraVideoIds: videos.slice(remainingVideos).map((item) => item.id),
    includedIds,
  };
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
        const selection = await loadSelection(tx, input.galleryId, input.photoIds, now);
        const {
          gallery,
          photos,
          videos,
          includedPhotoIds,
          includedVideoIds,
          extraPhotoIds,
          extraVideoIds,
        } = selection;
        const extraPhotos = extraPhotoIds.length;
        const extraVideos = extraVideoIds.length;
        const includedIds = [...includedPhotoIds, ...includedVideoIds];
        const extraIds = [...extraPhotoIds, ...extraVideoIds];

        if (extraPhotos > 0 && !gallery.photoPrice.isPositive()) {
          throw new BusinessRuleError("Preço da foto extra não configurado para a galeria.");
        }
        if (extraVideos > 0 && !gallery.videoPrice.isPositive()) {
          throw new BusinessRuleError("Preço do vídeo extra não configurado para a galeria.");
        }

        if (!await tx.galleries.grantIncludedPhotos(gallery.id, includedIds)) {
          throw new PhotoReservationConflictError();
        }
        if (extraIds.length === 0) {
          const free = finalizeSelectionCheckoutOutputSchema.parse({
            galleryId: gallery.id,
            selectedPhotos: photos.length,
            includedPhotos: photos.length,
            extraPhotos: 0,
            selectedVideos: videos.length,
            includedVideos: videos.length,
            extraVideos: 0,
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
        const price = gallery.priceSelection(extraPhotos, extraVideos);
        const items = [];
        if (extraPhotos > 0) {
          items.push(OrderItem.create({
            id: idFactory("item"),
            description: `Fotos extras — ${gallery.title}`,
            unitPrice: Money.fromCents(price.photoUnitPriceCents),
            quantity: extraPhotos,
          }));
        }
        if (extraVideos > 0) {
          items.push(OrderItem.create({
            id: idFactory("item"),
            description: `Vídeos extras — ${gallery.title}`,
            unitPrice: gallery.videoPrice,
            quantity: extraVideos,
          }));
        }
        const orderId = idFactory("order");
        const order = Order.create({
          id: orderId,
          type: OrderType.EXTRA_PHOTOS,
          galleryId: gallery.id,
          photoIds: extraIds,
          items,
          discount: Money.fromCents(price.discountCents),
          clientEmail,
          clientPhone: clientEmail ? Phone.create(input.phone) : undefined,
          createdAt: now,
        });
        order.requestPayment(input.paymentMethod);
        return {
          order,
          description: `Mídias extras da galeria ${gallery.id}`,
          details: {
            galleryId: gallery.id,
            selectedPhotos: photos.length,
            includedPhotos: photos.length - extraPhotos,
            extraPhotos,
            selectedVideos: videos.length,
            includedVideos: videos.length - extraVideos,
            extraVideos,
            amountCents: price.totalCents,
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
        const { gallery, includedIds, available } = await loadSelection(tx, input.galleryId, input.photoIds, now);
        if (available.length !== includedIds.size ||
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

    const payment = await readCheckoutPayment(this.deps.payments, result.externalId, input.paymentMethod);
    return finalizeSelectionCheckoutOutputSchema.parse({ ...result, payment });
  }
}
