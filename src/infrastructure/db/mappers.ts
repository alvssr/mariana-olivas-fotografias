import { Gallery } from "@/domain/entities/gallery";
import { GalleryPhoto } from "@/domain/entities/gallery-photo";
import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { PortfolioCollection } from "@/domain/entities/portfolio-collection";
import { PortfolioItem } from "@/domain/entities/portfolio-item";
import { Proposal, ProposalItem } from "@/domain/entities/proposal";
import { QuoteRequest } from "@/domain/entities/quote-request";
import { SiteContent } from "@/domain/entities/site-content";
import { Testimonial } from "@/domain/entities/testimonial";
import { Transaction } from "@/domain/entities/transaction";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Email } from "@/domain/value-objects/email";
import { Money } from "@/domain/value-objects/money";
import { Phone } from "@/domain/value-objects/phone";
import type { WebhookEvent } from "@/application/ports/webhook-event.repository";
import type {
  GalleryPhotoRow,
  GalleryRow,
  OrderItemRow,
  OrderRow,
  PortfolioCollectionRow,
  PortfolioItemRow,
  ProposalRow,
  QuoteRequestRow,
  SiteContentRow,
  TestimonialRow,
  TransactionRow,
  WebhookEventRow,
} from "./schema";

export function quoteRequestToRow(quote: QuoteRequest): QuoteRequestRow {
  return {
    id: quote.id,
    clientName: quote.clientName,
    email: quote.email.value,
    phone: quote.phone.value,
    eventType: quote.eventType,
    eventDate: quote.eventDate,
    eventTime: quote.eventTime,
    location: quote.location,
    message: quote.message,
    status: quote.status,
    linkedProposalId: quote.linkedProposalId,
    linkedGalleryId: quote.linkedGalleryId,
    createdAt: quote.createdAt,
  };
}

export interface QuoteRequestReconstitutionOptions {
  onLegacyEmail?: (context: { quoteRequestId: string }) => void;
}

export function quoteRequestFromRow(
  row: QuoteRequestRow,
  options: QuoteRequestReconstitutionOptions = {},
): QuoteRequest {
  let email: Email;
  try {
    email = Email.create(row.email);
  } catch {
    options.onLegacyEmail?.({ quoteRequestId: row.id });
    email = Email.reconstitute(row.email);
  }
  return QuoteRequest.create({
    id: row.id,
    clientName: row.clientName,
    email,
    phone: Phone.create(row.phone),
    eventType: row.eventType,
    eventDate: row.eventDate,
    eventTime: row.eventTime,
    location: row.location,
    message: row.message,
    status: row.status as QuoteRequestStatus,
    linkedProposalId: row.linkedProposalId ?? undefined,
    linkedGalleryId: row.linkedGalleryId ?? undefined,
    createdAt: row.createdAt,
  });
}

function proposalItemsToJson(items: ProposalItem[]) {
  return items.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    unitPriceCents: item.unitPrice.toCents(),
  }));
}

function proposalItemsFromJson(raw: unknown): ProposalItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ProposalItem[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const item = entry as {
      description?: unknown;
      quantity?: unknown;
      unitPriceCents?: unknown;
    };
    if (
      typeof item.description !== "string" ||
      typeof item.quantity !== "number" ||
      typeof item.unitPriceCents !== "number"
    ) {
      continue;
    }
    items.push(
      ProposalItem.create({
        description: item.description,
        quantity: item.quantity,
        unitPrice: Money.fromCents(item.unitPriceCents),
      }),
    );
  }
  return items;
}

export function proposalToRow(proposal: Proposal): ProposalRow {
  return {
    id: proposal.id,
    quoteRequestId: proposal.quoteRequestId,
    title: proposal.title,
    totalCents: proposal.total.toCents(),
    depositCents: proposal.depositAmount.toCents(),
    expiresAt: proposal.expiresAt,
    status: proposal.status,
    publicCode: proposal.publicCode,
    pinHash: proposal.pinHash,
    items: proposalItemsToJson(proposal.items),
    discountCents: proposal.discount.toCents(),
    paymentTerms: proposal.paymentTerms,
    deadlineDays: proposal.deadlineDays,
    serviceType: proposal.serviceType,
    durationMinutes: proposal.durationMinutes,
    includedPhotos: proposal.includedPhotos,
    extraPhotoPriceCents: proposal.extraPhotoPrice.toCents(),
    travelFeeCents: proposal.travelFee.toCents(),
    scopeNotes: proposal.scopeNotes,
    serviceDetails: proposal.serviceDetails,
    extraHourPriceCents: proposal.extraHourPrice?.toCents() ?? null,
    paymentCondition: proposal.paymentCondition,
    counterProposalMessage: proposal.counterProposalMessage,
    counterProposedAt: proposal.counterProposedAt,
    createdAt: proposal.createdAt,
    sentAt: proposal.sentAt,
    acceptedAt: proposal.acceptedAt,
    declinedAt: proposal.declinedAt,
  };
}

export function proposalFromRow(row: ProposalRow): Proposal {
  return Proposal.create({
    id: row.id,
    quoteRequestId: row.quoteRequestId,
    title: row.title,
    total: Money.fromCents(row.totalCents),
    depositAmount: Money.fromCents(row.depositCents),
    expiresAt: row.expiresAt,
    status: row.status as ProposalStatus,
    publicCode: row.publicCode,
    pinHash: row.pinHash,
    items: proposalItemsFromJson(row.items),
    discount: Money.fromCents(row.discountCents),
    paymentTerms: row.paymentTerms,
    deadlineDays: row.deadlineDays,
    serviceType: row.serviceType,
    durationMinutes: row.durationMinutes,
    includedPhotos: row.includedPhotos,
    extraPhotoPrice: Money.fromCents(row.extraPhotoPriceCents),
    travelFee: Money.fromCents(row.travelFeeCents),
    scopeNotes: row.scopeNotes,
    serviceDetails: row.serviceDetails,
    extraHourPrice: row.extraHourPriceCents == null ? null : Money.fromCents(row.extraHourPriceCents),
    paymentCondition: row.paymentCondition,
    counterProposalMessage: row.counterProposalMessage ?? null,
    counterProposedAt: row.counterProposedAt ?? null,
    createdAt: row.createdAt,
    sentAt: row.sentAt ?? undefined,
    acceptedAt: row.acceptedAt ?? undefined,
    declinedAt: row.declinedAt ?? undefined,
  });
}

export function galleryToRow(gallery: Gallery): GalleryRow {
  return {
    id: gallery.id,
    type: gallery.type,
    title: gallery.title,
    status: gallery.status,
    pinHash: gallery.pinHash,
    includedPhotos: gallery.includedPhotos,
    includedVideos: gallery.includedVideos,
    discountMinQuantity: gallery.discountMinQuantity,
    discountPercent: gallery.discountPercent,
    photoPriceCents: gallery.photoPrice.toCents(),
    videoPriceCents: gallery.videoPrice.toCents(),
    coverPhotoId: gallery.coverPhotoId,
    createdAt: gallery.createdAt,
    deliveredAt: gallery.deliveredAt,
    expiresAt: gallery.expiresAt,
  };
}

export function galleryFromRow(row: GalleryRow): Gallery {
  return Gallery.create({
    id: row.id,
    type: row.type as GalleryType,
    title: row.title,
    status: row.status as GalleryStatus,
    pinHash: row.pinHash ?? undefined,
    includedPhotos: row.includedPhotos,
    includedVideos: row.includedVideos,
    discountMinQuantity: row.discountMinQuantity,
    discountPercent: row.discountPercent,
    photoPrice: Money.fromCents(row.photoPriceCents),
    videoPrice: Money.fromCents(row.videoPriceCents),
    coverPhotoId: row.coverPhotoId,
    createdAt: row.createdAt,
    deliveredAt: row.deliveredAt ?? undefined,
    expiresAt: row.expiresAt ?? undefined,
  });
}

export function galleryPhotoToRow(photo: GalleryPhoto): Omit<GalleryPhotoRow, "uploadExpiresAt"> {
  return {
    id: photo.id,
    galleryId: photo.galleryId,
    fileName: photo.fileName,
    mediaType: photo.mediaType,
    originalKey: photo.originalKey,
    previewKey: photo.previewKey,
    width: photo.width,
    height: photo.height,
    selected: photo.selected,
    paid: photo.paid,
    includedInPackage: photo.includedInPackage,
    orderId: photo.orderId,
    displayOrder: photo.displayOrder,
  };
}

export function galleryPhotoFromRow(row: GalleryPhotoRow): GalleryPhoto {
  return GalleryPhoto.create({
    id: row.id,
    galleryId: row.galleryId,
    fileName: row.fileName,
    mediaType: row.mediaType as GalleryMediaType,
    originalKey: row.originalKey,
    previewKey: row.previewKey ?? undefined,
    width: row.width,
    height: row.height,
    selected: row.selected,
    paid: row.paid,
    includedInPackage: row.includedInPackage,
    orderId: row.orderId ?? undefined,
    displayOrder: row.displayOrder,
  });
}

export function orderToRow(order: Order): Omit<OrderRow, "downloadTokenHash"> {
  return {
    id: order.id,
    type: order.type,
    status: order.status,
    clientEmail: order.clientEmail?.value ?? null,
    clientPhone: order.clientPhone?.value ?? null,
    galleryId: order.galleryId,
    photoIds: [...order.photoIds],
    paymentMethod: order.paymentMethod,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    cancelledAt: order.cancelledAt,
    disputedAt: order.disputedAt,
    refundedAt: order.refundedAt,
    discountCents: order.discount?.toCents() ?? null,
    statusOverride: order.statusOverride,
  };
}

export function orderItemToRow(
  orderId: string,
  item: OrderItem,
  position: number,
): OrderItemRow {
  return {
    id: item.id,
    orderId,
    description: item.description,
    unitPriceCents: item.unitPrice.toCents(),
    quantity: item.quantity,
    position,
  };
}

function persistedEmail(raw: string): Email {
  try {
    return Email.create(raw);
  } catch {
    return Email.reconstitute(raw);
  }
}

export function orderFromRow(
  row: OrderRow,
  items: readonly OrderItemRow[],
): Order {
  const sorted = [...items].sort((a, b) => a.position - b.position);
  return Order.create({
    id: row.id,
    type: row.type as OrderType,
    status: row.status as OrderStatus,
    items: sorted.map((item) =>
      OrderItem.create({
        id: item.id,
        description: item.description,
        unitPrice: Money.fromCents(item.unitPriceCents),
        quantity: item.quantity,
      }),
    ),
    clientEmail: row.clientEmail ? persistedEmail(row.clientEmail) : undefined,
    clientPhone: row.clientPhone ? Phone.create(row.clientPhone) : undefined,
    galleryId: row.galleryId ?? undefined,
    photoIds: row.photoIds ?? [],
    paymentMethod: (row.paymentMethod as PaymentMethod | null) ?? undefined,
    createdAt: row.createdAt,
    paidAt: row.paidAt ?? undefined,
    cancelledAt: row.cancelledAt ?? undefined,
    disputedAt: row.disputedAt ?? undefined,
    refundedAt: row.refundedAt ?? undefined,
    discount: row.discountCents == null ? undefined : Money.fromCents(row.discountCents),
    statusOverride: row.statusOverride ?? undefined,
  });
}

export function transactionToRow(transaction: Transaction): TransactionRow {
  return {
    id: transaction.id,
    orderId: transaction.orderId,
    amountCents: transaction.amount.toCents(),
    gatewayNetCents: transaction.gatewayNet?.toCents() ?? null,
    method: transaction.method,
    status: transaction.status,
    externalId: transaction.externalId,
    createdAt: transaction.createdAt,
    processedAt: transaction.processedAt,
  };
}

export function transactionFromRow(row: TransactionRow): Transaction {
  return Transaction.create({
    id: row.id,
    orderId: row.orderId,
    amount: Money.fromCents(row.amountCents),
    gatewayNet: row.gatewayNetCents == null ? undefined : Money.fromCents(row.gatewayNetCents),
    method: row.method as PaymentMethod,
    status: row.status as TransactionStatus,
    externalId: row.externalId ?? undefined,
    createdAt: row.createdAt,
    processedAt: row.processedAt ?? undefined,
  });
}

export function webhookEventToRow(event: WebhookEvent): WebhookEventRow {
  return {
    id: event.id,
    gatewayEventId: event.gatewayEventId,
    provider: event.provider,
    eventType: event.eventType,
    receivedAt: event.receivedAt,
    processedAt: event.processedAt,
  };
}

export function webhookEventFromRow(row: WebhookEventRow): WebhookEvent {
  return {
    id: row.id,
    gatewayEventId: row.gatewayEventId,
    provider: row.provider,
    eventType: row.eventType,
    receivedAt: row.receivedAt,
    processedAt: row.processedAt,
  };
}

export function portfolioCollectionToRow(
  collection: PortfolioCollection,
): PortfolioCollectionRow {
  return {
    id: collection.id,
    name: collection.name,
    description: collection.description,
    coverImageUrl: collection.coverImageUrl,
    sortOrder: collection.sortOrder,
    published: collection.published,
    createdAt: collection.createdAt,
  };
}

export function portfolioCollectionFromRow(
  row: PortfolioCollectionRow,
): PortfolioCollection {
  return PortfolioCollection.create({
    id: row.id,
    name: row.name,
    description: row.description,
    coverImageUrl: row.coverImageUrl,
    sortOrder: row.sortOrder,
    published: row.published,
    createdAt: row.createdAt,
  });
}

export function portfolioItemToRow(item: PortfolioItem): PortfolioItemRow {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    imageUrl: item.imageUrl,
    images: item.images,
    collectionId: item.collectionId,
    description: item.description,
    featured: item.featured,
    published: item.published,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt,
  };
}

export function portfolioItemFromRow(row: PortfolioItemRow): PortfolioItem {
  const images =
    Array.isArray(row.images) && row.images.length > 0
      ? row.images.filter((image): image is string => typeof image === "string")
      : [row.imageUrl];
  return PortfolioItem.create({
    id: row.id,
    title: row.title,
    category: row.category,
    imageUrl: row.imageUrl,
    images: images.length > 0 ? images : [row.imageUrl],
    collectionId: row.collectionId ?? null,
    description: row.description,
    featured: row.featured,
    published: row.published,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
  });
}

export function testimonialToRow(item: Testimonial): TestimonialRow {
  return {
    id: item.id,
    clientName: item.clientName,
    content: item.content,
    rating: item.rating,
    imageUrl: item.imageUrl,
    featured: item.featured,
    published: item.published,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt,
  };
}

export function testimonialFromRow(row: TestimonialRow): Testimonial {
  return Testimonial.create({
    id: row.id,
    clientName: row.clientName,
    content: row.content,
    rating: row.rating,
    imageUrl: row.imageUrl ?? null,
    featured: row.featured,
    published: row.published,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
  });
}

export function siteContentToRow(content: SiteContent): SiteContentRow {
  return {
    id: content.id,
    heroImageUrl: content.heroImageUrl,
    heroImageFraming: content.heroImageFraming,
    heroImageAlt: content.heroImageAlt,
    heroKicker: content.heroKicker,
    heroTitle: content.heroTitle,
    heroDescription: content.heroDescription,
    heroPrimaryCtaLabel: content.heroPrimaryCtaLabel,
    heroSecondaryCtaLabel: content.heroSecondaryCtaLabel,
    aboutImageUrl: content.aboutImageUrl,
    aboutImageAlt: content.aboutImageAlt,
    aboutImageFraming: content.aboutImageFraming,
    aboutDescription: content.aboutDescription,
    studioName: content.studioName,
    studioLocation: content.studioLocation,
    studioEmail: content.studioEmail,
    studioWhatsApp: content.studioWhatsApp,
    instagramHandle: content.instagramHandle,
    updatedAt: content.updatedAt,
  };
}

export function siteContentFromRow(row: SiteContentRow): SiteContent {
  return SiteContent.create({
    id: row.id,
    heroImageUrl: row.heroImageUrl ?? null,
    heroImageFraming: row.heroImageFraming,
    heroImageAlt: row.heroImageAlt,
    heroKicker: row.heroKicker,
    heroTitle: row.heroTitle,
    heroDescription: row.heroDescription,
    heroPrimaryCtaLabel: row.heroPrimaryCtaLabel,
    heroSecondaryCtaLabel: row.heroSecondaryCtaLabel,
    aboutImageUrl: row.aboutImageUrl ?? null,
    aboutImageAlt: row.aboutImageAlt,
    aboutImageFraming: row.aboutImageFraming,
    aboutDescription: row.aboutDescription,
    studioName: row.studioName,
    studioLocation: row.studioLocation,
    studioEmail: row.studioEmail,
    studioWhatsApp: row.studioWhatsApp,
    instagramHandle: row.instagramHandle,
    updatedAt: row.updatedAt,
  });
}
