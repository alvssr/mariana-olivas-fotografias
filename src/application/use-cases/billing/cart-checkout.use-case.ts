import {
  cartCheckoutInputSchema,
  cartCheckoutOutputSchema,
  cartOrderInputSchema,
  cartOrderOutputSchema,
  deliveryReceiptSchema,
  type CartCheckoutOutput,
  type CartOrderOutput,
} from "@/application/dtos/cart";
import { IdempotencyConflictError, NotFoundError, PhotoReservationConflictError, RateLimitExceededError } from "@/application/errors/application-error";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";
import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import { Money } from "@/domain/value-objects/money";
import { Phone } from "@/domain/value-objects/phone";
import { albumDeliveryDeadline } from "@/domain/services/album-delivery";
import { loadSelection, type FinalizeSelectionCheckoutDeps } from "../galleries/finalize-selection-checkout.use-case";
import { UnlockGalleryByPinUseCase, type UnlockGalleryByPinDeps } from "../galleries/unlock-gallery-by-pin.use-case";
import { loadPurchasablePublicPhotos } from "../public-store/load-purchasable-public-photos";
import { isCheckoutRecord, type StoredCheckout } from "./checkout-contracts";
import { fingerprint } from "./checkout-fingerprint";
import { canDeliverOrder, findOrderByDeliveryLink, issueOrderDeliveryLink } from "./order-delivery-link";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { readCheckoutPayment, runCheckout } from "./run-checkout";
import { QuoteInstallmentUseCase, type InstallmentQuote } from "./quote-installment.use-case";

const SCOPE = "album-cart";
type Deps = FinalizeSelectionCheckoutDeps & UnlockGalleryByPinDeps & {
  clientKey?: string;
  sendOrderRecoveryMail?: SendOrderRecoveryMail;
};

/** Revalida preços e cotas, reserva extras e emite uma cobrança para todo o carrinho. */
export class CartCheckoutUseCase {
  constructor(private readonly deps: Deps) {}

  async execute(
    rawInput: unknown,
    remoteIp?: string,
    scheduleRecoveryMail?: (send: () => Promise<void>) => void,
  ): Promise<CartCheckoutOutput> {
    const input = cartCheckoutInputSchema.parse(rawInput);
    if (input.card && !remoteIp) throw new BusinessRuleError("Cartão indisponível. Escolha Pix ou boleto.");
    const method = PaymentMethod[input.paymentMethod];
    const requiredGroups = [...input.groups].sort((left, right) => left.albumId.localeCompare(right.albumId));
    const now = this.deps.now?.() ?? new Date();
    const idFactory = this.deps.idFactory ?? generateId;
    const clientEmail = Email.create(input.clientEmail);
    for (const group of requiredGroups) {
      if (group.kind === "PRIVATE_EXTRA") {
        await new UnlockGalleryByPinUseCase(this.deps).execute({
          galleryId: group.albumId, pin: group.pin, clientKey: this.deps.clientKey ?? "http",
        });
      }
    }
    const key = await fingerprint([input.downloadToken]);
    const quoteInstallments = new QuoteInstallmentUseCase(this.deps);
    const expectedBase = requiredGroups.reduce(
      (sum, group) => sum.add(Money.fromCents(group.expectedPrice.totalCents)), Money.zero(),
    );
    let installmentQuote: InstallmentQuote | undefined;
    const loadPurchasableAlbum = async (tx: UnitOfWorkContext, group: (typeof input.groups)[number]) => {
      const gallery = await tx.galleries.findById(group.albumId, "for-purchase");
      if (!gallery || gallery.isPrivate !== (group.kind === "PRIVATE_EXTRA") ||
          gallery.status !== GalleryStatus.DELIVERED) throw new NotFoundError("Álbum disponível para compra");
      gallery.assertNotExpired(now);
      return gallery;
    };
    const output = await runCheckout<CartCheckoutOutput>({
      ...this.deps,
      scope: SCOPE,
      key,
      phone: input.phone,
      cpfCnpj: input.cpfCnpj,
      customerName: input.clientName,
      card: input.card && remoteIp ? { ...input.card, remoteIp } : undefined,
      request: [requiredGroups.map(({ albumId, photoIds, kind, expectedPrice }) =>
        [albumId, kind, [...photoIds].sort(), expectedPrice]), input.paymentMethod, input.phone, input.cpfCnpj, clientEmail.value, input.clientName,
        ...(input.card ? [input.card.installments, input.card.installmentTotalCents] : [])],
      parseOutput: (value) => cartCheckoutOutputSchema.parse(value),
      newTransactionId: () => idFactory("transaction"),
      replayLegacy: async () => { throw new IdempotencyConflictError(); },
      beforeNewCheckout: input.card && input.card.installments > 1 && expectedBase.isPositive()
        ? async () => async () => { installmentQuote = await quoteInstallments.quote(expectedBase, input.card); }
        : undefined,
      prepare: async (tx) => {
        const orderId = idFactory("order");
        const items: OrderItem[] = [];
        const purchasedIds: string[] = [];
        const groups: CartCheckoutOutput["groups"] = [];
        for (const group of requiredGroups) {
          const gallery = await loadPurchasableAlbum(tx, group);
          const isPrivate = group.kind === "PRIVATE_EXTRA";
          const selection = isPrivate ? await loadSelection(tx, gallery.id, group.photoIds, now) : null;
          const publicPhotos = isPrivate ? [] : await loadPurchasablePublicPhotos(tx.galleries, gallery.id, group.photoIds);
          const photoIds = selection?.extraPhotoIds ?? publicPhotos.map(({ id }) => id);
          const videoIds = selection?.extraVideoIds ?? [];
          const price = gallery.priceSelection(photoIds.length, videoIds.length);
          const expected = group.expectedPrice;
          if (expected.totalCents !== price.totalCents || expected.photoCount !== photoIds.length ||
              expected.videoCount !== videoIds.length) {
            throw new BusinessRuleError("O preço ou a cota mudou. Reabra o álbum e revise a seleção.");
          }
          if ((photoIds.length && !gallery.photoPrice.isPositive()) ||
              (videoIds.length && !gallery.videoPrice.isPositive())) {
            throw new BusinessRuleError("Há mídias extras sem preço configurado.");
          }
          if (selection && !await tx.galleries.grantIncludedPhotos(gallery.id, [...selection.includedIds])) {
            throw new PhotoReservationConflictError();
          }
          const title = isPrivate ? "Álbum privado" : gallery.title;
          if (photoIds.length) items.push(OrderItem.create({
            id: idFactory("item"), description: `Fotos — ${title}`,
            unitPrice: Money.fromCents(price.photoUnitPriceCents), quantity: photoIds.length,
          }));
          if (videoIds.length) items.push(OrderItem.create({
            id: idFactory("item"), description: `Vídeos — ${title}`,
            unitPrice: gallery.videoPrice, quantity: videoIds.length,
          }));
          groups.push({
            albumId: gallery.id, title, kind: group.kind, photoCount: photoIds.length, videoCount: videoIds.length,
            subtotalCents: price.subtotalCents, discountCents: price.discountCents, totalCents: price.totalCents,
            publicPhotos: publicPhotos.map(({ id, fileName }) => ({ photoId: id, fileName })),
          });
          purchasedIds.push(...photoIds, ...videoIds);
        }
        if (!items.length) throw new BusinessRuleError("O carrinho não tem mídias a cobrar.");
        const base = groups.reduce((sum, group) => sum.add(Money.fromCents(group.totalCents)), Money.zero());
        const fee = quoteInstallments.feeFor(base, input.card, installmentQuote);
        if (fee.isPositive()) items.push(OrderItem.create({
          id: idFactory("item"), description: "Taxa de parcelamento", unitPrice: fee, quantity: 1,
        }));
        const order = Order.create({
          id: orderId, type: OrderType.ALBUM, items, photoIds: purchasedIds, clientEmail, createdAt: now,
          clientPhone: Phone.create(input.phone),
          discount: groups.reduce((sum, group) => sum.add(Money.fromCents(group.discountCents)), Money.zero()),
        });
        order.requestPayment(method);
        return { order, description: "Compra de mídias — Mariana Olivas Fotografias", details: {
          orderId, groups, installmentFeeCents: fee.isPositive() ? fee.toCents() : undefined,
        } };
      },
      beforeRetry: async (tx) => {
        for (const group of requiredGroups) await loadPurchasableAlbum(tx, group);
      },
      beforeChargeRetry: async (tx) => {
        for (const group of requiredGroups) {
          if (group.kind === "PUBLIC_ALBUM") await loadPurchasablePublicPhotos(tx.galleries, group.albumId, group.photoIds);
        }
      },
      afterReservation: async (tx, order) => {
        const purchased = new Set(order.photoIds);
        for (const group of requiredGroups) {
          if (group.kind === "PRIVATE_EXTRA" && !await tx.galleries.reservePhotos(
            group.albumId, group.photoIds.filter((id) => purchased.has(id)), order.id,
          )) throw new PhotoReservationConflictError();
        }
        const existing = await tx.orders.findByDownloadToken(input.downloadToken);
        if (existing && existing.id !== order.id) throw new IdempotencyConflictError();
        await tx.orders.setDownloadToken(order.id, input.downloadToken);
      },
      afterChargeRejected: (tx, order) => tx.galleries.releaseOrderPhotos(order.id),
    });
    const sender = this.deps.sendOrderRecoveryMail;
    if (!output.duplicate && sender) {
      const send = async () => {
        try {
          await sender({
            email: clientEmail.value, downloadToken: input.downloadToken, orderId: output.orderId, resend: false,
          });
        } catch {
          this.deps.logger.warn("cart.recovery_mail.failed", { orderId: output.orderId });
        }
      };
      if (scheduleRecoveryMail) scheduleRecoveryMail(send);
      else await send();
    }
    const payment = await readCheckoutPayment(this.deps.payments, output.externalId, method);
    return cartCheckoutOutputSchema.parse({ ...output, payment });
  }

  /** Recupera o recibo pelo comprovante opaco, sem retornar PIN ou endereço de e-mail. */
  async recover(rawInput: unknown, resend = false): Promise<CartOrderOutput> {
    const { downloadToken, includePayment } = cartOrderInputSchema.parse(rawInput);
    const key = await fingerprint([downloadToken]);
    const result = await this.deps.unitOfWork.run(async (tx) => {
      const record = await tx.idempotency.get<StoredCheckout<CartCheckoutOutput>>(SCOPE, key);
      const now = this.deps.now?.() ?? new Date();
      if (!isCheckoutRecord(record)) {
        if (resend) throw new NotFoundError("Pedido");
        const link = await findOrderByDeliveryLink(tx, downloadToken, now);
        if (!link) throw new NotFoundError("Pedido");
        return { delivery: deliveryReceiptSchema.parse({
          orderId: link.order.id, deliveryOnly: true, status: "PAID", canResend: false,
          groups: await this.deliveryGroups(tx, link.order, now),
        }) };
      }
      const receipt = record.state === "finished" ? record.output : { ...record.details, duplicate: false };
      const orderId = record.state === "finished" ? receipt.orderId : record.orderId;
      const order = await tx.orders.findByDownloadToken(downloadToken);
      if (!order || order.id !== orderId || order.id !== receipt.orderId) throw new NotFoundError("Pedido");
      const groups = canDeliverOrder(order) ? await this.deliveryGroups(tx, order, now) : [];
      const pending = order.status === OrderStatus.PENDING || order.status === OrderStatus.AWAITING_PAYMENT;
      const charges = includePayment && pending && this.deps.payments.readPaymentDetails
        ? await tx.transactions.findByOrderId(order.id) : [];
      return { order, receipt, groups, pending, charges };
    });
    if (result.delivery) return result.delivery;
    const { order, receipt, pending, charges } = result;
    const sender = this.deps.sendOrderRecoveryMail;
    const email = order.clientEmail;
    if (resend) {
      if (!sender || !email) throw new BusinessRuleError("Reenvio por e-mail indisponível para este pedido.");
      const limit = await this.deps.rateLimiter.consume({
        key: `cart-email:${order.id}`, limit: 3, windowSeconds: 3600,
      });
      if (!limit.allowed) throw new RateLimitExceededError(limit.retryAfterSeconds);
      const deliveryToken = await this.deps.unitOfWork.run(async (tx) => {
        const current = await tx.orders.findByIdForUpdate(order.id);
        if (!current?.clientEmail || current.clientEmail.value !== email.value) throw new NotFoundError("Pedido");
        return canDeliverOrder(current) ? issueOrderDeliveryLink(tx, current, this.deps.now?.() ?? new Date()) : undefined;
      });
      await sender({ email: email.value, downloadToken: deliveryToken ?? downloadToken, orderId: order.id, resend: true, delivery: !!deliveryToken });
    }
    const payment = charges.length === 1
      ? await readCheckoutPayment(this.deps.payments, charges[0].externalId, order.paymentMethod) : undefined;
    return cartOrderOutputSchema.parse({
      ...receipt,
      groups: receipt.groups.map((group) => {
        const available = result.groups.find(({ albumId }) => albumId === group.albumId);
        return { ...group, publicPhotos: available?.publicPhotos ?? [], privateMedia: available?.privateMedia };
      }),
      status: pending ? "PENDING" : order.isPaid && !order.isDisputed ? "PAID" : "UNAVAILABLE",
      payment,
      canResend: !!sender && !!email,
    });
  }

  /** Lista só os IDs comprados; nomes de arquivos privados ficam ocultos até o download com PIN. */
  private async deliveryGroups(tx: UnitOfWorkContext, order: Order, now: Date) {
    const photos = await tx.galleries.findPhotosByIds(order.photoIds);
    const byAlbum = Map.groupBy(photos, ({ galleryId }) => galleryId);
    const groups = await Promise.all([...byAlbum].map(async ([albumId, purchased]) => {
      const gallery = await tx.galleries.findById(albumId);
      if (!gallery) return [];
      if (gallery.isExpired(now)) {
        if (!gallery.expiresAt || albumDeliveryDeadline(order, gallery.expiresAt) <= now.getTime()) return [];
      } else if (gallery.status !== GalleryStatus.DELIVERED) return [];
      const media = gallery.isPrivate ? purchased.filter(({ orderId }) => orderId === order.id) : purchased;
      const stills = media.filter((photo) => photo.mediaType === GalleryMediaType.PHOTO);
      return [{
        albumId,
        title: gallery.isPrivate ? "Álbum privado" : gallery.title,
        kind: gallery.isPrivate ? "PRIVATE_EXTRA" : "PUBLIC_ALBUM",
        photoCount: stills.length,
        videoCount: media.length - stills.length,
        publicPhotos: gallery.isPrivate ? [] : stills.map(({ id, fileName }) => ({ photoId: id, fileName })),
        privateMedia: gallery.isPrivate ? media.map(({ id }) => id) : undefined,
      }];
    }));
    return groups.flat();
  }
}
