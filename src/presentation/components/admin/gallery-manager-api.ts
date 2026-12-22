/**
 * Chamadas HTTP do setor Galerias & Portfólio Admin.
 * Mantém os endpoints e formatos de payload consumidos pelos casos de uso.
 */

import type {
  AdminGallerySummary,
  CreateGalleryOutput,
  DeleteGalleryOutput,
  ListAdminGalleryMediaOutput,
  ProcessPhotoDerivativesOutput,
  RequestPhotoUploadBatchOutput,
  UpdateGalleryOutput,
  UpdateGalleryStatusOutput,
} from "@/application/dtos/admin";
import type { GalleryStatus } from "@/domain/enums/gallery-status";
import {
  AdminHttpError,
  HTTP_UNAUTHORIZED,
  assertAdminResponse,
  readApiErrorMessage,
} from "./admin-http";

const GALLERIES_ENDPOINT = "/api/admin/galleries";
const UPLOADS_ENDPOINT = "/api/admin/uploads";
const DERIVATIVES_ENDPOINT = "/api/admin/derivatives";
const JSON_HEADERS = { "Content-Type": "application/json" } as const;

function galleryEndpoint(galleryId: string): string {
  return `${GALLERIES_ENDPOINT}/${encodeURIComponent(galleryId)}`;
}

/** Carrega os álbuns cadastrados no painel administrativo. */
export async function listAdminGalleries(): Promise<AdminGallerySummary[]> {
  const response = await fetch(GALLERIES_ENDPOINT, { cache: "no-store" });
  await assertAdminResponse(
    response,
    "Não foi possível carregar as galerias.",
  );
  const payload = (await response.json()) as { items: AdminGallerySummary[] };
  return payload.items;
}

/** Carrega as mídias de um álbum para a aba de seleção/remoção em lote. */
export async function listAdminGalleryMedia(
  galleryId: string,
  signal?: AbortSignal,
): Promise<ListAdminGalleryMediaOutput> {
  const response = await fetch(`${galleryEndpoint(galleryId)}/media`, {
    cache: "no-store",
    signal,
  });
  if (response.status === HTTP_UNAUTHORIZED) {
    throw new AdminHttpError("Sessão expirada.", response.status);
  }
  await assertAdminResponse(response, "Falha ao carregar mídias.");
  return (await response.json()) as ListAdminGalleryMediaOutput;
}

/** Cria um álbum (público ou privado) e devolve o registro persistido. */
export async function createAdminGallery(
  payload: Record<string, unknown>,
): Promise<CreateGalleryOutput> {
  const response = await fetch(GALLERIES_ENDPOINT, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertAdminResponse(response, "Falha ao salvar as alterações.");
  return (await response.json()) as CreateGalleryOutput;
}

/** Atualiza a configuração de um álbum existente. */
export async function updateAdminGallery(
  galleryId: string,
  payload: Record<string, unknown>,
): Promise<UpdateGalleryOutput> {
  const response = await fetch(galleryEndpoint(galleryId), {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(payload),
  });
  await assertAdminResponse(response, "Falha ao salvar as alterações.");
  return (await response.json()) as UpdateGalleryOutput;
}

/** Consulta o impacto do arquivamento sem modificar o álbum. */
export async function previewAdminGalleryArchive(galleryId: string): Promise<DeleteGalleryOutput> {
  const response = await fetch(galleryEndpoint(galleryId), { cache: "no-store" });
  await assertAdminResponse(response, "Não foi possível consultar o histórico do álbum.");
  return (await response.json()) as DeleteGalleryOutput;
}

/** Arquiva o álbum confirmando a quantidade de pedidos informada ao administrador. */
export async function deleteAdminGallery(galleryId: string, confirmedOrderCount: number): Promise<void> {
  const response = await fetch(galleryEndpoint(galleryId), {
    method: "DELETE",
    headers: JSON_HEADERS,
    body: JSON.stringify({ confirmedOrderCount }),
  });
  await assertAdminResponse(response, "Falha ao salvar as alterações.");
}

/** Remove mídias selecionadas de um álbum respeitando as travas do backend. */
export async function deleteAdminGalleryMedia(
  galleryId: string,
  photoIds: readonly string[],
): Promise<void> {
  const response = await fetch(`${galleryEndpoint(galleryId)}/media`, {
    method: "DELETE",
    headers: JSON_HEADERS,
    body: JSON.stringify({ photoIds }),
  });
  await assertAdminResponse(response, "Falha ao salvar as alterações.");
}

/** Atualiza o status do álbum (publicar/entregar) com retorno tipado. */
export async function updateAdminGalleryStatus(
  galleryId: string,
  status: GalleryStatus,
): Promise<UpdateGalleryStatusOutput> {
  const response = await fetch(`${galleryEndpoint(galleryId)}/status`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ status }),
  });
  if (response.status === HTTP_UNAUTHORIZED) {
    throw new AdminHttpError("Sessão expirada.", response.status);
  }
  if (!response.ok) {
    throw new AdminHttpError(
      await readApiErrorMessage(
        response,
        "Não foi possível atualizar o status da galeria.",
      ),
      response.status,
    );
  }
  return (await response.json()) as UpdateGalleryStatusOutput;
}

/** Solicita tickets de upload em lote para os arquivos já medidos. */
export async function requestPhotoUploadBatch(input: {
  galleryId: string;
  files: Array<{
    fileName: string;
    contentType: string;
    sizeBytes: number;
    mediaType: "PHOTO" | "VIDEO";
    width: number;
    height: number;
  }>;
}): Promise<RequestPhotoUploadBatchOutput> {
  const response = await fetch(UPLOADS_ENDPOINT, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(input),
  });
  await assertAdminResponse(response, "Falha ao salvar as alterações.");
  return (await response.json()) as RequestPhotoUploadBatchOutput;
}

/** Envia o arquivo original para a URL pré-assinada do bucket privado. */
export async function uploadFileToPresignedUrl(
  uploadUrl: string,
  file: File,
): Promise<void> {
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!response.ok) {
    throw new Error("Falha ao enviar o arquivo.");
  }
}

/** Dispara a geração das prévias com marca d'água após o upload. */
export async function processPhotoDerivatives(input: {
  galleryId: string;
  photoIds: string[];
  watermarkText?: string;
}): Promise<ProcessPhotoDerivativesOutput> {
  const response = await fetch(DERIVATIVES_ENDPOINT, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(input),
  });
  if (response.status === HTTP_UNAUTHORIZED) {
    throw new AdminHttpError("Sessão expirada.", response.status);
  }
  if (!response.ok) {
    throw new AdminHttpError(
      await readApiErrorMessage(response, "Falha ao gerar prévias das fotos."),
      response.status,
    );
  }
  return (await response.json()) as ProcessPhotoDerivativesOutput;
}
