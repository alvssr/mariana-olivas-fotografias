import { Gallery } from "@/domain/entities/gallery";
import { GalleryPhoto } from "@/domain/entities/gallery-photo";
import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { PortfolioCollection } from "@/domain/entities/portfolio-collection";
import { PortfolioItem } from "@/domain/entities/portfolio-item";
import { Proposal } from "@/domain/entities/proposal";
import { QuoteRequest } from "@/domain/entities/quote-request";
import { SiteContent } from "@/domain/entities/site-content";
import { Testimonial } from "@/domain/entities/testimonial";
import { Transaction } from "@/domain/entities/transaction";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { Email } from "@/domain/value-objects/email";
import { Money } from "@/domain/value-objects/money";
import { Phone } from "@/domain/value-objects/phone";

export const FIXED_NOW = new Date("2026-05-01T12:00:00.000Z");

export function aQuoteRequest(
  overrides: Partial<Parameters<typeof QuoteRequest.create>[0]> = {},
): QuoteRequest {
  return QuoteRequest.create({
    id: "quote-1",
    clientName: "Ana Souza",
    email: Email.create("ana@example.com"),
    phone: Phone.create("11912345678"),
    eventType: "Casamento",
    eventDate: new Date("2026-09-12T12:00:00.000Z"),
    location: "São Paulo",
    createdAt: FIXED_NOW,
    ...overrides,
  });
}

export const PROPOSAL_PIN = "A2B3C4";

export function aProposal(
  overrides: Partial<Parameters<typeof Proposal.create>[0]> = {},
): Proposal {
  return Proposal.create({
    id: "proposal-1",
    quoteRequestId: "quote-1",
    title: "Proposta Casamento",
    pinHash: `argon2id$${PROPOSAL_PIN}`,
    total: Money.fromCents(500000),
    depositAmount: Money.fromCents(150000),
    expiresAt: new Date("2026-06-01T12:00:00.000Z"),
    createdAt: FIXED_NOW,
    ...overrides,
  });
}

export function aGallery(
  overrides: Partial<Parameters<typeof Gallery.create>[0]> = {},
): Gallery {
  return Gallery.create({
    id: "gallery-1",
    type: GalleryType.PRIVATE,
    title: "Casamento Ana e João",
    pinHash: "argon2id$123456",
    includedPhotos: 2,
    extraPhotoUnitPrice: Money.fromCents(2500),
    createdAt: FIXED_NOW,
    ...overrides,
  });
}

export function aDeliveredGallery(
  overrides: Partial<Parameters<typeof Gallery.create>[0]> = {},
): Gallery {
  const gallery = aGallery({ status: GalleryStatus.READY, ...overrides });
  gallery.deliver(FIXED_NOW);
  return gallery;
}

export function aPhoto(
  overrides: Partial<Parameters<typeof GalleryPhoto.create>[0]> = {},
): GalleryPhoto {
  return GalleryPhoto.create({
    id: "photo-1",
    galleryId: "gallery-1",
    fileName: "IMG_0001.jpg",
    originalKey: "galleries/gallery-1/originals/IMG_0001.jpg",
    previewKey: "galleries/gallery-1/previews/IMG_0001.jpg",
    width: 6000,
    height: 4000,
    displayOrder: 0,
    ...overrides,
  });
}

export function anOrder(
  overrides: Partial<Parameters<typeof Order.create>[0]> = {},
): Order {
  return Order.create({
    id: "order-1",
    type: OrderType.EXTRA_PHOTOS,
    items: [
      OrderItem.create({
        id: "item-1",
        description: "Fotos extras",
        unitPrice: Money.fromCents(2500),
        quantity: 2,
      }),
    ],
    clientEmail: Email.create("ana@example.com"),
    galleryId: "gallery-1",
    createdAt: FIXED_NOW,
    ...overrides,
  });
}

export function aPaidOrder(
  overrides: Partial<Parameters<typeof Order.create>[0]> = {},
): Order {
  const order = anOrder(overrides);
  order.requestPayment(PaymentMethod.PIX);
  order.confirmPayment(FIXED_NOW);
  return order;
}

export function aTransaction(
  overrides: Partial<Parameters<typeof Transaction.create>[0]> = {},
): Transaction {
  return Transaction.create({
    id: "transaction-1",
    orderId: "order-1",
    amount: Money.fromCents(5000),
    method: PaymentMethod.PIX,
    externalId: "pay_order-1_1",
    createdAt: FIXED_NOW,
    ...overrides,
  });
}

export function aPortfolioItem(
  overrides: Partial<Parameters<typeof PortfolioItem.create>[0]> = {},
): PortfolioItem {
  return PortfolioItem.create({
    id: "portfolio-1",
    title: "Ensaio editorial",
    category: "Editorial",
    imageUrl: "https://cdn.test/portfolio.jpg",
    published: true,
    createdAt: FIXED_NOW,
    ...overrides,
  });
}

export function aPortfolioCollection(
  overrides: Partial<Parameters<typeof PortfolioCollection.create>[0]> = {},
): PortfolioCollection {
  return PortfolioCollection.create({
    id: "collection-1",
    name: "Casamentos",
    description: "Cerimônias íntimas e elopements",
    published: true,
    createdAt: FIXED_NOW,
    ...overrides,
  });
}

export function aTestimonial(
  overrides: Partial<Parameters<typeof Testimonial.create>[0]> = {},
): Testimonial {
  return Testimonial.create({
    id: "testimonial-1",
    clientName: "Camila Ferreira",
    content: "A Mariana nos deixou completamente à vontade durante o ensaio.",
    rating: 5,
    published: true,
    createdAt: FIXED_NOW,
    ...overrides,
  });
}

export function aSiteContent(
  overrides: Partial<Parameters<typeof SiteContent.create>[0]> = {},
): SiteContent {
  return SiteContent.create({
    heroImageUrl: "/api/media/site/uploads/hero.jpg",
    heroImageAlt: "Casal sob luz dourada",
    heroKicker: "São Paulo · Brasil",
    heroTitle: "Título editorial do Hero",
    heroDescription: "Descrição curta do Hero.",
    heroPrimaryCtaLabel: "Solicitar orçamento",
    heroSecondaryCtaLabel: "Explorar portfólio",
    aboutImageUrl: "/api/media/site/uploads/sobre.jpg",
    aboutImageAlt: "Retrato no estúdio",
    aboutDescription: "Primeiro parágrafo do Sobre.\n\nSegundo parágrafo.",
    updatedAt: FIXED_NOW,
    ...overrides,
  });
}
