import type { RequestPhotoUploadBatchOutput } from "@/application/dtos/admin";
import { MAX_PHOTO_UPLOAD_BYTES } from "@/application/shared/photo-upload-limits";
import { GalleryType } from "@/domain/enums/gallery-type";
import type { BadgeTone } from "../../ui/badge";

export const MAX_TICKET_FILES = 5;
export const DIMENSION_CONCURRENCY = 3;

export const PHOTO_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
] as const;

const UPLOAD_MIME_BY_EXTENSION: Readonly<Partial<Record<string, string>>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

export type UploadStatus =
  | "pending"
  | "uploading"
  | "processing"
  | "done"
  | "error";

export type UploadTicket = RequestPhotoUploadBatchOutput["uploads"][number];

export interface GalleryQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  status: UploadStatus;
  message?: string;
  ticket?: UploadTicket;
  transferred?: boolean;
}

export const UPLOAD_TONES: Record<UploadStatus, BadgeTone> = {
  pending: "muted",
  uploading: "soft",
  processing: "soft",
  done: "primary",
  error: "error",
};

export const UPLOAD_LABELS: Record<UploadStatus, string> = {
  pending: "Aguardando",
  uploading: "Enviando",
  processing: "Processando",
  done: "Concluído",
  error: "Erro",
};

/** Indica se o tipo MIME pertence aos formatos de imagem aceitos no upload. */
export function isPhotoMimeType(type: string): boolean {
  return (PHOTO_MIME_TYPES as readonly string[]).includes(type);
}

/** Indica se o tipo MIME pertence aos formatos de vídeo aceitos em álbum privado. */
export function isVideoMimeType(type: string): boolean {
  return (VIDEO_MIME_TYPES as readonly string[]).includes(type);
}

/** Vídeos só são aceitos em álbuns privados; álbuns públicos são só fotos. */
export function acceptsVideoForAlbum(type: GalleryType): boolean {
  return type === GalleryType.PRIVATE;
}

/** Lista de tipos MIME e extensões aceitos pelo input conforme o tipo do álbum. */
export function acceptedUploadMimeTypes(type: GalleryType): string {
  const mimeTypes: readonly string[] = [
    ...PHOTO_MIME_TYPES,
    ...(acceptsVideoForAlbum(type) ? VIDEO_MIME_TYPES : []),
  ];
  const extensions = Object.entries(UPLOAD_MIME_BY_EXTENSION)
    .filter(([, mimeType]) => mimeType && mimeTypes.includes(mimeType))
    .map(([extension]) => extension);
  return [...mimeTypes, ...extensions].join(",");
}

/**
 * Classifica arquivos da fila em aceitos e rejeitados, preservando as mensagens
 * de validação exibidas ao administrador (formato e limite de 50 MB).
 */
export function classifyUploadFiles(
  files: readonly File[],
  albumType: GalleryType,
): { accepted: File[]; rejected: string[] } {
  const accepted: File[] = [];
  const rejected: string[] = [];

  files.forEach((file) => {
    const extension = file.name.toLowerCase().match(/\.[^.]+$/)?.[0] ?? "";
    const mimeType = UPLOAD_MIME_BY_EXTENSION[extension];
    if (!mimeType || (file.type && file.type !== mimeType) ||
        (isVideoMimeType(mimeType) && !acceptsVideoForAlbum(albumType))) {
      rejected.push(`${file.name} (formato não suportado)`);
      return;
    }
    if (file.size <= 0 || file.size > MAX_PHOTO_UPLOAD_BYTES) {
      rejected.push(`${file.name} (acima de 50 MB)`);
      return;
    }
    accepted.push(file.type ? file : new File([file], file.name, { type: mimeType, lastModified: file.lastModified }));
  });

  return { accepted, rejected };
}

/** Verifica se a fila contém vídeo (bloqueado ao salvar álbum público). */
export function queueHasVideo(
  queue: readonly Pick<GalleryQueueItem, "file">[],
): boolean {
  return queue.some((item) => isVideoMimeType(item.file.type));
}

/** Gera identificador estável para uma entrada da fila de upload. */
export function makeQueueId(file: File, index: number): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${index}-${file.name}`;
}

/** Executa workers assíncronos com limite de concorrência preservando a ordem. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await worker(items[index]!, index);
      }
    },
  );
  await Promise.all(runners);
  return results;
}

/** Lê largura e altura de fotos ou vídeos locais antes de solicitar o ticket. */
export async function getMediaDimensions(
  file: File,
): Promise<{ width: number; height: number }> {
  if (file.type.startsWith("video/")) {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    try {
      return await new Promise<{ width: number; height: number }>(
        (resolve, reject) => {
          video.preload = "metadata";
          video.onloadedmetadata = () =>
            resolve({ width: video.videoWidth, height: video.videoHeight });
          video.onerror = () => reject(new Error("Vídeo inválido."));
          video.src = url;
        },
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (typeof createImageBitmap === "function") {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return { width: bitmap.width, height: bitmap.height };
      }
    } catch {
      bitmap = null;
    } finally {
      bitmap?.close();
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Imagem inválida."));
      element.src = url;
    });
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
      throw new Error("Imagem inválida.");
    }
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
