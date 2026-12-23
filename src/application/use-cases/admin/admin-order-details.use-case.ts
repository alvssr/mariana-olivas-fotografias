import { z } from "zod";
import { idSchema } from "@/application/dtos/common";
import { requestOriginalDownloadOutputSchema } from "@/application/dtos/galleries";
import { NotFoundError, RateLimitExceededError } from "@/application/errors/application-error";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { StoragePort } from "@/application/ports/storage.port";
import type { UnitOfWorkContext, UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type { Gallery } from "@/domain/entities/gallery";
import type { Order } from "@/domain/entities/order";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { albumDeliveryDeadline } from "@/domain/services/album-delivery";
import { canDeliverOrder, issueOrderDeliveryLink } from "../billing/order-delivery-link";
import { canOverrideOrderStatus } from "../billing/payment-webhook-transitions";
import { resolveAdminMediaPreview } from "./list-admin-gallery-media.use-case";

const inputSchema = z.object({ orderId: idSchema, transactionId: idSchema });
const downloadInputSchema = inputSchema.extend({ photoId: idSchema });
const deliveryInputSchema = inputSchema.extend({ action: z.enum(["email", "share"]).default("email") });
const MAX_ARCHIVE_PHOTOS = 500;

interface AdminOrderDetailsDeps {
  unitOfWork: UnitOfWorkPort;
  storage: StoragePort;
  rateLimiter: RateLimiterPort;
  sendOrderRecoveryMail?: SendOrderRecoveryMail;
  payments?: PaymentGatewayPort;
  now?: () => Date;
}

function canShareDelivery(order: Order, transactionStatus: TransactionStatus, hasMedia: boolean): boolean {
  return canDeliverOrder(order) && transactionStatus === TransactionStatus.PAID && hasMedia;
}

async function findOrderTransaction(tx: UnitOfWorkContext, orderId: string, transactionId: string) {
  const order = await tx.orders.findByIdForUpdate(orderId);
  const transaction = await tx.transactions.findById(transactionId);
  if (!order || transaction?.orderId !== order.id) throw new NotFoundError("Pedido");
  return { order, transaction };
}

function photoDownloadSeconds(gallery: Gallery, order: Order, now: Date): number {
  const closedAt = gallery.expiresAt;
  const availableSeconds = closedAt && gallery.isExpired(now)
    ? Math.floor((albumDeliveryDeadline(order, closedAt) - now.getTime()) / 1000)
    : gallery.availableSeconds(now);
  return Math.min(120, availableSeconds);
}

/** Consulta detalhes da transação selecionada e reemite o acesso ao comprador registrado. */
export class AdminOrderDetailsUseCase {
  constructor(private readonly deps: AdminOrderDetailsDeps) {}

  async execute(rawInput: unknown) {
    const { orderId, transactionId } = inputSchema.parse(rawInput);
    const { details, photos } = await this.deps.unitOfWork.run(async (tx) => {
      const { order, transaction } = await findOrderTransaction(tx, orderId, transactionId);

      const media = await tx.galleries.findPhotosByIds(order.photoIds);
      const photos = new Map(media.map((photo) => [photo.id, photo]));
      const discount = order.discount;
      const audit = order.statusOverride;
      const details = {
        orderId,
        transactionId,
        createdAt: order.createdAt.toISOString(),
        origin: order.type,
        method: transaction.method,
        orderStatus: order.status,
        transactionStatus: transaction.status,
        grossCents: discount ? order.total.add(discount).toCents() : null,
        discountCents: discount?.toCents() ?? null,
        netCents: order.total.toCents(),
        buyerEmail: order.clientEmail?.value ?? null,
        buyerPhone: order.clientPhone?.value ?? null,
        items: order.items.map(({ id, description, quantity, subtotal }) => ({
          id, description, quantity, subtotalCents: subtotal.toCents(),
        })),
        photoIds: order.photoIds,
        gatewayReference: transaction.externalId,
        paidAt: order.paidAt?.toISOString() ?? null,
        cancelledAt: order.cancelledAt?.toISOString() ?? null,
        refunded: order.status === OrderStatus.REFUNDED || transaction.status === TransactionStatus.REFUNDED,
        refundedAt: order.refundedAt?.toISOString() ??
          (audit?.status === OrderStatus.REFUNDED ? audit.updatedAt : null),
        disputedAt: order.disputedAt?.toISOString() ?? null,
        statusOverride: audit,
        canOverrideStatus: canOverrideOrderStatus(order.status, transaction.status),
        canShareDelivery: canShareDelivery(order, transaction.status, media.length > 0),
        canResendDelivery: Boolean(this.deps.sendOrderRecoveryMail && order.clientEmail) &&
          canShareDelivery(order, transaction.status, media.length > 0),
      };
      return { details, photos };
    });

    const { photoIds, ...result } = details;
    const media = await Promise.all(photoIds.map(async (id) => {
      const photo = photos.get(id);
      const previewUrl = photo?.mediaType === GalleryMediaType.PHOTO && photo.previewKey !== photo.originalKey
        ? await resolveAdminMediaPreview(this.deps.storage, photo).catch(() => null)
        : null;
      return { id, fileName: photo?.fileName ?? null, mediaType: photo?.mediaType ?? null, previewUrl };
    }));
    if (!result.buyerPhone && media.length > 0 && result.buyerEmail && result.gatewayReference) {
      const phone = await this.deps.payments?.findOrderBuyerPhone?.(orderId, result.gatewayReference, result.buyerEmail)
        .catch(() => undefined);
      if (phone) return { ...result, media, buyerPhone: phone };
    }
    return { ...result, media };
  }

  async download(rawInput: unknown) {
    const { orderId, transactionId, photoId } = downloadInputSchema.parse(rawInput);
    return this.deps.unitOfWork.run(async (tx) => {
      const candidate = await tx.galleries.findPhotoById(photoId);
      if (!candidate) throw new NotFoundError("Foto");
      // Match the gallery-before-order lock order used by customer downloads and archival.
      const gallery = await tx.galleries.findById(candidate.galleryId, "for-purchase");
      const { order, transaction } = await findOrderTransaction(tx, orderId, transactionId);
      const photo = await tx.galleries.findPhotoById(photoId);
      if (!gallery || photo?.galleryId !== gallery.id || photo.mediaType !== GalleryMediaType.PHOTO ||
          !order.photoIds.includes(photo.id)) throw new NotFoundError("Foto");

      const expiresInSeconds = photoDownloadSeconds(gallery, order, this.deps.now?.() ?? new Date());
      if (!canShareDelivery(order, transaction.status, true) || expiresInSeconds < 1) {
        throw new BusinessRuleError("Download indisponível para este pedido.");
      }
      const signed = await this.deps.storage.createDownloadUrl({ key: photo.originalKey, expiresInSeconds, noStore: true });
      return requestOriginalDownloadOutputSchema.parse({
        url: signed.url, expiresAt: signed.expiresAt.toISOString(), expiresInSeconds, fileName: photo.fileName,
      });
    });
  }

  async prepareArchive(rawInput: unknown, signal: AbortSignal) {
    const { orderId, transactionId } = inputSchema.parse(rawInput);
    return this.deps.unitOfWork.run(async (tx) => {
      const snapshot = await tx.orders.findById(orderId);
      if (!snapshot) throw new NotFoundError("Pedido");
      const candidatePhotos = await tx.galleries.findPhotosByIds(snapshot.photoIds);
      const galleryIds = [...new Set(candidatePhotos.filter((photo) => photo.mediaType === GalleryMediaType.PHOTO)
        .map((photo) => photo.galleryId))].sort();
      const galleries = new Map<string, Gallery>();
      // Lock galleries in a consistent order before locking the order, as for individual downloads.
      for (const id of galleryIds) {
        signal.throwIfAborted();
        const gallery = await tx.galleries.findById(id, "for-purchase");
        if (gallery) galleries.set(id, gallery);
      }
      const { order, transaction } = await findOrderTransaction(tx, orderId, transactionId);
      const ids = order.photoIds;
      const media = new Map((await tx.galleries.findPhotosByIds(ids)).map((photo) => [photo.id, photo]));
      const photos = ids.flatMap((id) => {
        const photo = media.get(id);
        return photo?.mediaType === GalleryMediaType.PHOTO ? [photo] : [];
      });
      if (photos.length > MAX_ARCHIVE_PHOTOS) {
        throw new BusinessRuleError(`O ZIP aceita até ${MAX_ARCHIVE_PHOTOS} fotos. Baixe as fotos pelas miniaturas.`);
      }
      if (media.size !== ids.length || !canShareDelivery(order, transaction.status, photos.length > 0)) {
        throw new BusinessRuleError("ZIP indisponível para este pedido.");
      }

      const now = this.deps.now?.() ?? new Date();
      let expiresInSeconds = 120;
      for (const photo of photos) {
        const gallery = galleries.get(photo.galleryId);
        if (!gallery) throw new BusinessRuleError("ZIP indisponível para este pedido.");
        expiresInSeconds = Math.min(expiresInSeconds, photoDownloadSeconds(gallery, order, now));
      }
      if (expiresInSeconds < 1) throw new BusinessRuleError("ZIP indisponível para este pedido.");
      return { photos, expiresInSeconds };
    });
  }

  /** Emite um link sob demanda para compartilhar ou reenviar ao e-mail do pedido. */
  async deliver(rawInput: unknown): Promise<string | undefined> {
    const { orderId, transactionId, action } = deliveryInputSchema.parse(rawInput);
    const send = this.deps.sendOrderRecoveryMail;
    const delivery = await this.deps.unitOfWork.run(async (tx) => {
      const { order, transaction } = await findOrderTransaction(tx, orderId, transactionId);
      const email = order.clientEmail?.value;
      const media = await tx.galleries.findPhotosByIds(order.photoIds);
      if (!canShareDelivery(order, transaction.status, media.length > 0) || (action === "email" && (!email || !send))) {
        throw new BusinessRuleError("Entrega indisponível para este pedido.");
      }
      const limit = await this.deps.rateLimiter.consume({
        key: action === "email" ? `cart-email:${order.id}` : `order-share:${order.id}`, limit: 3, windowSeconds: 3600,
      });
      if (!limit.allowed) throw new RateLimitExceededError(limit.retryAfterSeconds);
      const downloadToken = await issueOrderDeliveryLink(tx, order, this.deps.now?.() ?? new Date());
      return { email, downloadToken, orderId, resend: true, delivery: true } as const;
    });
    if (action === "share") return delivery.downloadToken;
    if (send && delivery.email) await send({ ...delivery, email: delivery.email });
  }
}

export type AdminOrderDetails = Awaited<ReturnType<AdminOrderDetailsUseCase["execute"]>>;
