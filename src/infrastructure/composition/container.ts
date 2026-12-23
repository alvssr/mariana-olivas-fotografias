import { drizzle } from "drizzle-orm/node-postgres";
import Redis from "ioredis";
import { Pool } from "pg";
import { orderDeliveryPath } from "@/application/dtos/cart";
import type { AvailabilitySource } from "@/application/use-cases/availability/list-monthly-availability.use-case";
import { DrizzleAvailabilityRepository } from "@/infrastructure/db/repositories/availability.repository";
import type { AdminAuthorizationPort } from "@/application/ports/admin-authorization.port";
import type { AdminCredentialsRepository } from "@/application/ports/admin-credentials.repository";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import type { OrderRepository } from "@/application/ports/order.repository";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { PaymentWebhookMapperPort } from "@/application/ports/payment-webhook-mapper.port";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";
import type { ProposalRepository } from "@/application/ports/proposal.repository";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";
import type { SiteContentRepository } from "@/application/ports/site-content.repository";
import type { StoragePort } from "@/application/ports/storage.port";
import type { TestimonialRepository } from "@/application/ports/testimonial.repository";
import type { TransactionRepository } from "@/application/ports/transaction.repository";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type { WatermarkPort } from "@/application/ports/watermark.port";
import type { WebhookEventRepository } from "@/application/ports/webhook-event.repository";
import type { WebhookVerifierPort } from "@/application/ports/webhook-verifier.port";
import { getEnv, type Env } from "@/infrastructure/config/env";
import * as schema from "@/infrastructure/db/schema";
import { DrizzleAdminCredentialsRepository } from "@/infrastructure/db/repositories/admin-credentials.repository";
import {
  DrizzleAdminSessionRepository,
  DrizzleGalleryRepository,
  DrizzleOrderRepository,
  DrizzlePortfolioCollectionRepository,
  DrizzlePortfolioRepository,
  DrizzleProposalRepository,
  DrizzleQuoteRequestRepository,
  DrizzleTestimonialRepository,
  DrizzleTransactionRepository,
  DrizzleUnitOfWork,
  DrizzleWebhookEventRepository,
  DrizzleSiteContentRepository,
} from "@/infrastructure/db/repositories";
import { AsaasPaymentGateway } from "@/infrastructure/payments/asaas-payment-gateway";
import {
  AsaasWebhookPayloadMapper,
  AsaasWebhookVerifier,
} from "@/infrastructure/payments/asaas-webhook";
import { ConsoleLogger } from "@/infrastructure/security/console-logger";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { RedisRateLimiter } from "@/infrastructure/security/redis-rate-limiter";
import { ADMIN_PASSWORD_COST, ScryptHasher } from "@/infrastructure/security/scrypt-hasher";
import { R2StorageAdapter } from "@/infrastructure/storage/r2-storage";
import { SharpWatermarkAdapter } from "@/infrastructure/storage/sharp-watermark";

export interface AppContainer {
  quoteRequests: QuoteRequestRepository;
  availability: AvailabilitySource;
  proposals: ProposalRepository;
  galleries: GalleryRepository;
  orders: OrderRepository;
  sendOrderRecoveryMail?: SendOrderRecoveryMail;
  transactions: TransactionRepository;
  webhookEvents: WebhookEventRepository;
  portfolio: PortfolioRepository;
  portfolioCollections: PortfolioCollectionRepository;
  testimonials: TestimonialRepository;
  siteContent: SiteContentRepository;
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  storage: StoragePort;
  watermark: WatermarkPort;
  hasher: HasherPort;
  rateLimiter: RateLimiterPort;
  logger: LoggerPort;
  webhookVerifier: WebhookVerifierPort;
  webhookMapper: PaymentWebhookMapperPort;
  adminAuth: AdminAuthorizationPort;
  adminCredentials: AdminCredentialsRepository;
  adminPasswordHasher: HasherPort;
}

/**
 * Composition root: único ponto que conhece implementações concretas.
 * As camadas internas dependem apenas das portas (Dependency Rule —
 * Martin, Clean Architecture; ADR-0001).
 */
export function createContainer(env: Env): AppContainer {
  const logger = new ConsoleLogger(env.NODE_ENV);
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
  pool.on("error", (error: Error) => {
    logger.error("postgres.pool.error", { errorName: error.name });
  });
  const db = drizzle(pool, { schema });
  const adminSessions = new DrizzleAdminSessionRepository(db);
  let rateLimiter: RedisRateLimiter | undefined;
  const storage = new R2StorageAdapter(env);
  const unitOfWork = new DrizzleUnitOfWork(db);
  const { RESEND_API_KEY: emailApiKey, ORDER_EMAIL_FROM: emailFrom } = env;

  return {
    quoteRequests: new DrizzleQuoteRequestRepository(db, logger),
    availability: new DrizzleAvailabilityRepository(db),
    proposals: new DrizzleProposalRepository(db),
    galleries: new DrizzleGalleryRepository(db),
    orders: new DrizzleOrderRepository(db),
    sendOrderRecoveryMail: emailApiKey && emailFrom ? async ({ email, downloadToken, orderId, resend, delivery }) => {
      const url = new URL(delivery ? orderDeliveryPath(downloadToken) : "/galeria", env.APP_URL);
      if (!delivery) url.hash = new URLSearchParams({ pedido: downloadToken }).toString();
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(5_000),
        headers: {
          Authorization: `Bearer ${emailApiKey}`,
          "Content-Type": "application/json",
          ...(!resend ? { "Idempotency-Key": `${delivery ? "order-delivery" : "order-recovery"}/${orderId}` } : {}),
        },
        body: JSON.stringify({
          from: `Mariana Olivas Fotografias <${emailFrom}>`,
          to: [email],
          subject: delivery ? "Entrega do seu pedido — Mariana Olivas Fotografias" : "Acompanhe seu pedido — Mariana Olivas Fotografias",
          text: delivery
            ? `Acesse suas mídias em até 7 dias: ${url}\nÁlbuns privados continuam exigindo o PIN do estúdio.`
            : `Acompanhe o pagamento e acesse suas mídias: ${url}\nOs arquivos são liberados após a confirmação. Álbuns privados continuam exigindo o PIN do estúdio.`,
        }),
      });
      if (!response.ok) throw new Error("Não foi possível enviar o e-mail do pedido.");
    } : undefined,
    transactions: new DrizzleTransactionRepository(db),
    webhookEvents: new DrizzleWebhookEventRepository(db),
    portfolio: new DrizzlePortfolioRepository(db),
    portfolioCollections: new DrizzlePortfolioCollectionRepository(db),
    testimonials: new DrizzleTestimonialRepository(db),
    siteContent: new DrizzleSiteContentRepository(db),
    unitOfWork,
    payments: new AsaasPaymentGateway(env, unitOfWork),
    storage,
    watermark: new SharpWatermarkAdapter(storage.s3, storage.bucketName),
    hasher: new ScryptHasher(),
    get rateLimiter() {
      if (!rateLimiter) {
        if (!env.REDIS_URL) {
          throw new Error("REDIS_URL é obrigatória para operações com limite de tentativas.");
        }
        const redis = new Redis(env.REDIS_URL, {
          lazyConnect: true,
          maxRetriesPerRequest: 2,
          enableOfflineQueue: true,
        });
        redis.on("error", (error: Error) => {
          logger.error("redis.connection.error", { errorName: error.name });
        });
        rateLimiter = new RedisRateLimiter(redis, env.JWT_SECRET);
      }
      return rateLimiter;
    },
    logger,
    webhookVerifier: new AsaasWebhookVerifier(env.ASAAS_WEBHOOK_SECRET),
    webhookMapper: new AsaasWebhookPayloadMapper(),
    adminAuth: new JwtAdminAuthorization(env.JWT_SECRET, adminSessions),
    adminCredentials: new DrizzleAdminCredentialsRepository(db, env.ADMIN_PASSWORD_HASH),
    adminPasswordHasher: new ScryptHasher(ADMIN_PASSWORD_COST),
  };
}

interface ContainerGlobal {
  __marianaContainer?: AppContainer;
}

/**
 * Container memoizado. Em desenvolvimento o Next recarrega módulos; usar o
 * objeto global evita abrir múltiplos pools de conexão.
 */
export function getContainer(): AppContainer {
  const globalRef = globalThis as typeof globalThis & ContainerGlobal;
  if (!globalRef.__marianaContainer) {
    globalRef.__marianaContainer = createContainer(getEnv());
  }
  return globalRef.__marianaContainer;
}
