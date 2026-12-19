import type {
  ContentImageUploadScope,
  RequestContentImageUploadOutput,
} from "@/application/dtos/content";
import { MAX_CONTENT_IMAGES_PER_UPLOAD, MAX_CONTENT_IMAGE_BYTES } from "@/application/shared/content-upload-limits";

const SUPPORTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export class ContentUploadError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ContentUploadError";
  }
}

async function readErrorMessage(response: Response, fallback: string) {
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
  } | null;
  return payload?.message ?? fallback;
}

export function isValidContentImageFile(file: File): boolean {
  return (
    SUPPORTED_IMAGE_TYPES.includes(file.type) &&
    file.size > 0 &&
    file.size <= MAX_CONTENT_IMAGE_BYTES
  );
}

export function validateContentImageFiles(files: readonly File[]): string[] {
  const rejected: string[] = [];
  for (const file of files) {
    if (!isValidContentImageFile(file)) {
      if (!SUPPORTED_IMAGE_TYPES.includes(file.type)) {
        rejected.push(`${file.name} (formato não suportado)`);
      } else {
        rejected.push(`${file.name} (acima de 50 MB)`);
      }
    }
  }
  return rejected;
}

/**
 * Envia imagens editoriais em lote para o bucket privado via URLs
 * pré-assinadas e devolve os caminhos públicos internos `/api/media/...`
 * na mesma ordem dos arquivos (OWASP API1 — sem exposição de chaves).
 */
export async function uploadContentImages(
  scope: ContentImageUploadScope,
  files: readonly File[],
): Promise<string[]> {
  const accepted = files.filter(isValidContentImageFile);
  if (accepted.length === 0) return [];

  const urls: string[] = [];
  for (
    let offset = 0;
    offset < accepted.length;
    offset += MAX_CONTENT_IMAGES_PER_UPLOAD
  ) {
    const batch = accepted.slice(offset, offset + MAX_CONTENT_IMAGES_PER_UPLOAD);
    const response = await fetch("/api/admin/content/uploads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope,
        files: batch.map((file) => ({
          fileName: file.name,
          contentType: file.type,
          sizeBytes: file.size,
        })),
      }),
    });
    if (response.status === 401) {
      throw new ContentUploadError(
        "Sessão expirada. Faça login novamente.",
        response.status,
      );
    }
    if (!response.ok) {
      throw new ContentUploadError(
        await readErrorMessage(response, "Não foi possível preparar o upload."),
        response.status,
      );
    }
    const payload = (await response.json()) as RequestContentImageUploadOutput;
    for (let index = 0; index < batch.length; index += 1) {
      const file = batch[index]!;
      const ticket = payload.uploads[index];
      if (!ticket) {
        throw new ContentUploadError(
          `Ticket de upload indisponível para ${file.name}.`,
        );
      }
      const put = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!put.ok) {
        throw new ContentUploadError(`Falha ao enviar ${file.name}.`);
      }
      urls.push(ticket.publicUrl);
    }
  }
  return urls;
}
