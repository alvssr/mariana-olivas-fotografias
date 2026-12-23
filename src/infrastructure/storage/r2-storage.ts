import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  PresignedDownloadInput,
  PresignedUploadInput,
  PresignedUrlResult,
  StoragePort,
} from "@/application/ports/storage.port";
import type { Env } from "@/infrastructure/config/env";

const DEFAULT_UPLOAD_TTL = 600;
const DEFAULT_DOWNLOAD_TTL = 180;
const MAX_TTL = 3600;

function clampTtl(seconds: number | undefined, fallback: number): number {
  if (!seconds || !Number.isFinite(seconds)) {
    return fallback;
  }
  return Math.min(MAX_TTL, Math.max(1, Math.floor(seconds)));
}

/**
 * Storage S3-compatível com Cloudflare R2 como padrão. Originais permanecem em bucket
 * privado; o acesso ocorre apenas por URLs assinadas de curta duração
 * (OWASP API1 — IDOR; ADR-0006).
 */
export class R2StorageAdapter implements StoragePort {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(env: Env) {
    this.bucket = env.R2_BUCKET;
    const customEndpoint = env.S3_ENDPOINT;
    this.client = new S3Client({
      region: env.S3_REGION ?? (customEndpoint ? "us-east-1" : "auto"),
      endpoint: customEndpoint ?? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      },
      forcePathStyle: env.S3_FORCE_PATH_STYLE ?? true,
      // Alguns provedores S3-compatíveis não implementam os checksums opcionais do SDK.
      ...(customEndpoint && {
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      }),
    });
  }

  async createUploadUrl(
    input: PresignedUploadInput,
  ): Promise<PresignedUrlResult> {
    const ttl = clampTtl(input.expiresInSeconds, DEFAULT_UPLOAD_TTL);
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        ContentType: input.contentType,
      }),
      { expiresIn: ttl },
    );
    return {
      url,
      key: input.key,
      expiresAt: new Date(Date.now() + ttl * 1000),
    };
  }

  async createDownloadUrl(
    input: PresignedDownloadInput,
  ): Promise<PresignedUrlResult> {
    const ttl = clampTtl(input.expiresInSeconds, DEFAULT_DOWNLOAD_TTL);
    const url = await getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: input.key,
        ...(input.noStore && { ResponseCacheControl: "private, no-store" }),
      }),
      { expiresIn: ttl },
    );
    return {
      url,
      key: input.key,
      expiresAt: new Date(Date.now() + ttl * 1000),
    };
  }

  async getObjectSize(key: string, signal: AbortSignal): Promise<number | undefined> {
    const object = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }), { abortSignal: signal });
    return object.ContentLength;
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  get s3(): S3Client {
    return this.client;
  }

  get bucketName(): string {
    return this.bucket;
  }
}
