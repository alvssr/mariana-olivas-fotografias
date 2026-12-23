export interface PresignedUrlResult {
  url: string;
  key: string;
  expiresAt: Date;
}

export interface PresignedUploadInput {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}

export interface PresignedDownloadInput {
  key: string;
  expiresInSeconds?: number;
  /** Solicita uma resposta que não pode ficar no cache HTTP. */
  noStore?: boolean;
}

/**
 * Armazenamento de objetos privados (Cloudflare R2). Originais nunca são
 * expostos diretamente; apenas URLs assinadas de curta duração
 * (OWASP API1; ADR-0006).
 */
export interface StoragePort {
  createUploadUrl(input: PresignedUploadInput): Promise<PresignedUrlResult>;
  createDownloadUrl(input: PresignedDownloadInput): Promise<PresignedUrlResult>;
  getObjectSize(key: string, signal: AbortSignal): Promise<number | undefined>;
  deleteObject(key: string): Promise<void>;
}
