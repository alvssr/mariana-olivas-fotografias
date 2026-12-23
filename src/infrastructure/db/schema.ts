import type { OrderStatusOverride } from "@/domain/entities/order";
import type { ProposalServiceDetails } from "@/domain/entities/proposal";
import type { SiteImageFraming } from "@/domain/entities/site-content";
import {
  bigint,
  boolean,
  type AnyPgColumn,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Schema relacional do estúdio. Valores monetários são inteiros em centavos
 * (bigint) — nunca float (ADR-0005). Chaves de idempotência e eventos de
 * webhook possuem restrições de unicidade no banco para garantir
 * idempotência mesmo sob concorrência (Kleppmann, DDIA).
 */

export const quoteRequests = pgTable(
  "quote_requests",
  {
    id: text("id").primaryKey(),
    clientName: text("client_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    eventType: text("event_type").notNull(),
    eventDate: timestamp("event_date", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    eventTime: text("event_time"),
    location: text("location").notNull(),
    message: text("message").notNull().default(""),
    status: text("status").notNull(),
    linkedProposalId: text("linked_proposal_id"),
    linkedGalleryId: text("linked_gallery_id").references((): AnyPgColumn => galleries.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
  },
  (table) => [index("quote_requests_email_idx").on(table.email)],
);

export const proposals = pgTable(
  "proposals",
  {
    id: text("id").primaryKey(),
    quoteRequestId: text("quote_request_id")
      .notNull()
      .references(() => quoteRequests.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    depositCents: bigint("deposit_cents", { mode: "number" }).notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    status: text("status").notNull(),
    publicCode: text("public_code").notNull(),
    pinHash: text("pin_hash"),
    items: jsonb("items").notNull().default([]),
    discountCents: bigint("discount_cents", { mode: "number" })
      .notNull()
      .default(0),
    paymentTerms: text("payment_terms").notNull().default(""),
    deadlineDays: integer("deadline_days").notNull().default(0),
    serviceType: text("service_type").notNull().default(""),
    durationMinutes: integer("duration_minutes").notNull().default(0),
    includedPhotos: integer("included_photos").notNull().default(0),
    extraPhotoPriceCents: bigint("extra_photo_price_cents", { mode: "number" })
      .notNull()
      .default(0),
    travelFeeCents: bigint("travel_fee_cents", { mode: "number" })
      .notNull()
      .default(0),
    scopeNotes: text("scope_notes").notNull().default(""),
    serviceDetails: jsonb("service_details").$type<ProposalServiceDetails>(),
    extraHourPriceCents: bigint("extra_hour_price_cents", { mode: "number" }),
    paymentCondition: text("payment_condition").notNull().default(""),
    counterProposalMessage: text("counter_proposal_message"),
    counterProposedAt: timestamp("counter_proposed_at", {
      withTimezone: true,
      mode: "date",
    }),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true, mode: "date" }),
    declinedAt: timestamp("declined_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    index("proposals_quote_request_idx").on(table.quoteRequestId),
    uniqueIndex("proposals_public_code_idx").on(table.publicCode),
  ],
);

export const proposalContracts = pgTable("proposal_contracts", {
  proposalId: text("proposal_id").primaryKey().references(() => proposals.id, { onDelete: "cascade" }),
  clauses: text("clauses").notNull(),
});

export const galleries = pgTable("galleries", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull(),
  pinHash: text("pin_hash"),
  includedPhotos: integer("included_photos").notNull().default(0),
  includedVideos: integer("included_videos").notNull().default(0),
  discountMinQuantity: integer("discount_min_quantity").notNull().default(0),
  discountPercent: integer("discount_percent").notNull().default(0),
  photoPriceCents: bigint("photo_price_cents", { mode: "number" })
    .notNull()
    .default(0),
  videoPriceCents: bigint("video_price_cents", { mode: "number" })
    .notNull()
    .default(0),
  coverPhotoId: text("cover_photo_id"),
  createdAt: timestamp("created_at", {
    withTimezone: true,
    mode: "date",
  }).notNull(),
  deliveredAt: timestamp("delivered_at", {
    withTimezone: true,
    mode: "date",
  }),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }),
});

export const galleryPhotos = pgTable(
  "gallery_photos",
  {
    id: text("id").primaryKey(),
    galleryId: text("gallery_id")
      .notNull()
      .references(() => galleries.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    mediaType: text("media_type").notNull().default("PHOTO"),
    originalKey: text("original_key").notNull(),
    previewKey: text("preview_key"),
    uploadExpiresAt: timestamp("upload_expires_at", { withTimezone: true, mode: "date" }),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    selected: boolean("selected").notNull().default(false),
    paid: boolean("paid").notNull().default(false),
    includedInPackage: boolean("included_in_package").notNull().default(false),
    orderId: text("order_id"),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (table) => [
    index("gallery_photos_order_idx").on(table.orderId),
    index("gallery_photos_gallery_idx").on(
      table.galleryId,
      table.displayOrder,
      table.id,
    ),
  ],
);

export const galleryMediaCleanup = pgTable(
  "gallery_media_cleanup",
  {
    galleryId: text("gallery_id").notNull(),
    objectKey: text("object_key").notNull(),
    notBefore: timestamp("not_before", { withTimezone: true, mode: "date" }),
  },
  (table) => [primaryKey({ columns: [table.galleryId, table.objectKey] })],
);

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    status: text("status").notNull(),
    clientEmail: text("client_email"),
    clientPhone: text("client_phone"),
    galleryId: text("gallery_id"),
    // Lista de fotos do pedido. Em álbuns públicos, o status do pedido rege o acesso a elas.
    photoIds: jsonb("photo_ids").$type<string[]>().notNull().default([]),
    downloadTokenHash: text("download_token_hash"),
    paymentMethod: text("payment_method"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true, mode: "date" }),
    cancelledAt: timestamp("cancelled_at", {
      withTimezone: true,
      mode: "date",
    }),
    disputedAt: timestamp("disputed_at", { withTimezone: true, mode: "date" }),
    refundedAt: timestamp("refunded_at", { withTimezone: true, mode: "date" }),
    discountCents: bigint("discount_cents", { mode: "number" }),
    statusOverride: jsonb("status_override").$type<OrderStatusOverride>(),
  },
  (table) => [
    index("orders_client_email_idx").on(table.clientEmail),
    uniqueIndex("orders_download_token_hash_uq").on(table.downloadTokenHash),
    index("orders_created_at_idx").on(table.createdAt),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    unitPriceCents: bigint("unit_price_cents", { mode: "number" }).notNull(),
    quantity: integer("quantity").notNull(),
    position: integer("position").notNull().default(0),
  },
  (table) => [index("order_items_order_idx").on(table.orderId)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    gatewayNetCents: bigint("gateway_net_cents", { mode: "number" }),
    method: text("method").notNull(),
    status: text("status").notNull(),
    externalId: text("external_id"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
      mode: "date",
    }),
  },
  (table) => [
    uniqueIndex("transactions_external_id_uq").on(table.externalId),
    index("transactions_order_idx").on(table.orderId),
  ],
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: text("id").primaryKey(),
    gatewayEventId: text("gateway_event_id").notNull(),
    provider: text("provider").notNull(),
    eventType: text("event_type").notNull(),
    receivedAt: timestamp("received_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    processedAt: timestamp("processed_at", {
      withTimezone: true,
      mode: "date",
    }),
  },
  (table) => [
    uniqueIndex("webhook_events_gateway_event_uq").on(table.gatewayEventId),
  ],
);

export const adminCredentials = pgTable("admin_credentials", {
  id: text("id").primaryKey(),
  passwordHash: text("password_hash"),
  version: integer("version").notNull().default(0),
});

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: text("id").primaryKey(),
    subject: text("subject").notNull(),
    credentialVersion: integer("credential_version").notNull().default(0),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    revokedAt: timestamp("revoked_at", {
      withTimezone: true,
      mode: "date",
    }),
  },
  (table) => [
    index("admin_sessions_subject_idx").on(table.subject),
    index("admin_sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const idempotencyRecords = pgTable(
  "idempotency_records",
  {
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    value: jsonb("value").notNull(),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.scope, table.key] })],
);

export const portfolioCollections = pgTable(
  "portfolio_collections",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    coverImageUrl: text("cover_image_url"),
    sortOrder: integer("sort_order").notNull().default(0),
    published: boolean("published").notNull().default(false),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
  },
  (table) => [
    index("portfolio_collections_published_idx").on(
      table.published,
      table.sortOrder,
    ),
  ],
);

export const portfolioItems = pgTable(
  "portfolio_items",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    category: text("category").notNull(),
    imageUrl: text("image_url").notNull(),
    images: jsonb("images").$type<string[]>().notNull().default([]),
    collectionId: text("collection_id").references(() => portfolioCollections.id, {
      onDelete: "set null",
    }),
    description: text("description").notNull().default(""),
    featured: boolean("featured").notNull().default(false),
    published: boolean("published").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
  },
  (table) => [
    index("portfolio_category_idx").on(table.category),
    index("portfolio_collection_idx").on(table.collectionId),
    index("portfolio_published_idx").on(table.published, table.createdAt),
  ],
);

export const testimonials = pgTable(
  "testimonials",
  {
    id: text("id").primaryKey(),
    clientName: text("client_name").notNull(),
    content: text("content").notNull(),
    rating: integer("rating"),
    imageUrl: text("image_url"),
    featured: boolean("featured").notNull().default(false),
    published: boolean("published").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
  },
  (table) => [
    index("testimonials_published_idx").on(table.published, table.sortOrder),
  ],
);

export const siteContent = pgTable("site_content", {
  id: text("id").primaryKey(),
  heroImageUrl: text("hero_image_url"),
  heroImageFraming: jsonb("hero_image_framing").$type<SiteImageFraming>(),
  heroImageAlt: text("hero_image_alt").notNull().default(""),
  heroKicker: text("hero_kicker").notNull().default(""),
  heroTitle: text("hero_title").notNull().default(""),
  heroDescription: text("hero_description").notNull().default(""),
  heroPrimaryCtaLabel: text("hero_primary_cta_label").notNull().default(""),
  heroSecondaryCtaLabel: text("hero_secondary_cta_label")
    .notNull()
    .default(""),
  aboutImageUrl: text("about_image_url"),
  aboutImageAlt: text("about_image_alt").notNull().default(""),
  aboutImageFraming: jsonb("about_image_framing").$type<SiteImageFraming>(),
  aboutDescription: text("about_description").notNull().default(""),
  studioName: text("studio_name").notNull().default(""),
  studioLocation: text("studio_location").notNull().default(""),
  studioEmail: text("studio_email").notNull().default(""),
  studioWhatsApp: text("studio_whatsapp").notNull().default(""),
  instagramHandle: text("instagram_handle").notNull().default(""),
  updatedAt: timestamp("updated_at", {
    withTimezone: true,
    mode: "date",
  }).notNull(),
});

export type QuoteRequestRow = typeof quoteRequests.$inferSelect;
export type ProposalRow = typeof proposals.$inferSelect;
export type GalleryRow = typeof galleries.$inferSelect;
export type GalleryPhotoRow = typeof galleryPhotos.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type WebhookEventRow = typeof webhookEvents.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
export type PortfolioCollectionRow = typeof portfolioCollections.$inferSelect;
export type PortfolioItemRow = typeof portfolioItems.$inferSelect;
export type TestimonialRow = typeof testimonials.$inferSelect;
export type SiteContentRow = typeof siteContent.$inferSelect;
