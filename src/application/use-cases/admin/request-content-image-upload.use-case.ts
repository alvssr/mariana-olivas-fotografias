import {
  requestContentImageUploadInputSchema,
  requestContentImageUploadOutputSchema,
  type RequestContentImageUploadOutput,
} from "@/application/dtos/content";
import { InvalidUploadError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { StoragePort } from "@/application/ports/storage.port";
import { generateId } from "@/application/shared/id";

const UPLOAD_TTL_SECONDS = 600;
const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp)$/i;
const SUPPORTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

function safeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? raw;
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/\.{2,}/g, ".");
  if (cleaned.length === 0 || cleaned.startsWith(".")) {
    throw new InvalidUploadError("Nome de arquivo inválido.");
  }
  return cleaned;
}

export interface RequestContentImageUploadDeps {
  storage: StoragePort;
  logger: LoggerPort;
  idFactory?: () => string;
}

/**
 * Emite URLs assinadas de upload direto para imagens editoriais (portfólio,
 * capas de coleção e depoimentos). O arquivo é enviado ao bucket privado e
 * exibido publicamente via rota de mídia com chave validada (OWASP API1).
 */
export class RequestContentImageUploadUseCase {
  constructor(private readonly deps: RequestContentImageUploadDeps) {}

  async execute(rawInput: unknown): Promise<RequestContentImageUploadOutput> {
    const input = requestContentImageUploadInputSchema.parse(rawInput);
    const idFactory = this.deps.idFactory ?? generateId;
    const prefix =
      input.scope === "testimonial"
        ? "testimonials"
        : input.scope === "hero" || input.scope === "about"
          ? "site"
          : "portfolio";
    const uploads: RequestContentImageUploadOutput["uploads"] = [];

    for (const file of input.files) {
      const fileName = safeFileName(file.fileName);
      if (
        !SUPPORTED_IMAGE_TYPES.includes(file.contentType) ||
        !IMAGE_EXTENSIONS.test(fileName)
      ) {
        throw new InvalidUploadError(
          `Formato de imagem não suportado para ${file.fileName}. Use JPEG, PNG ou WebP.`,
        );
      }
      const id = idFactory("content-image");
      const key = `${prefix}/uploads/${id}-${fileName}`;
      const signed = await this.deps.storage.createUploadUrl({
        key,
        contentType: file.contentType,
        expiresInSeconds: UPLOAD_TTL_SECONDS,
      });
      uploads.push({
        id,
        key,
        fileName,
        uploadUrl: signed.url,
        publicUrl: `/api/media/${key}`,
        expiresAt: signed.expiresAt.toISOString(),
      });
    }

    this.deps.logger.info(
      "admin.content-image-upload.batch-requested",
      sanitizeLogContext({
        scope: input.scope,
        count: uploads.length,
      }),
    );

    return requestContentImageUploadOutputSchema.parse({ uploads });
  }
}
