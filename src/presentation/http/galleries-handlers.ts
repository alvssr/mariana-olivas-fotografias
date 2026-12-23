import { unlockGalleryInputSchema } from "@/application/dtos";
import * as cases from "@/application/use-cases";
import { CartCheckoutUseCase } from "@/application/use-cases/billing/cart-checkout.use-case";
import { after } from "next/server";
import type { AppContainer } from "@/infrastructure/composition/container";
import {
  bodyField,
  bodyWithPathId,
  command,
  galleryPin,
  lastPathSegment,
  pathSegmentFromEnd,
  query,
  route,
} from "./http-utils";
import { json, readJson } from "./responses";
import {
  cardCheckoutIp,
  enforcePublicWriteRateLimit,
} from "./card-checkout-request";

const GALLERY_ID_FIELD = "galleryId";
const GALLERY_ID_SEGMENT_FROM_END = 2;
const STATUS_FIELD = "status";

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return request.headers.get("x-real-ip")?.trim() || "http";
}

/** Compra pública de fotos de álbuns de eventos. */
export const purchase = route(async (deps, request) => {
  await enforcePublicWriteRateLimit(request, deps, "public-store-purchase", 10, 600);
  const body = await readJson(request);
  return json(await new cases.PurchasePublicPhotosUseCase(deps).execute(body));
});

/** Cria ou recupera a cobrança única do carrinho de álbuns. */
export const cartCheckout = route(async (deps, request) => {
  const body = await readJson(request, 512 * 1024);
  // shortcut: post-response delivery has no durable retry; use an outbox if delivery must survive shutdown.
  return json(await new CartCheckoutUseCase(deps).execute(
    body, await cardCheckoutIp(request, body, deps), (send) => after(send),
  ));
});
export const cartStatus = route(async (deps, request) =>
  json(await new CartCheckoutUseCase(deps).recover(await readJson(request))),
);
export const resendCartOrder = route(async (deps, request) =>
  json(await new CartCheckoutUseCase(deps).recover(await readJson(request), true)),
);
/** Solicita lote de upload de fotos para uma galeria (admin). */
export const uploads = command(cases.RequestPhotoUploadBatchUseCase, true);

/** Processa derivados e marcas d'água das fotos enviadas (admin). */
export const derivatives = command(cases.ProcessPhotoDerivativesUseCase, true);

/** Anonimiza dados pessoais de clientes conforme a LGPD (admin). */
export const anonymize = command(cases.AnonymizeCustomerDataUseCase, true);

/** Cria uma galeria (admin, HTTP 201). */
export const createGallery = command(cases.CreateGalleryUseCase, true, 201);

/** Atualiza os dados de uma galeria pelo id na URL (admin). */
export const updateGallery = route(async (deps, request) => {
  const galleryId = lastPathSegment(request);
  const body = await readJson(request);
  return json(
    await new cases.UpdateGalleryUseCase(deps).execute(
      bodyWithPathId(body, GALLERY_ID_FIELD, galleryId),
    ),
  );
}, true);

/** Lista galerias no painel administrativo (admin). */
export const adminGalleries = route(
  async (deps) => json(await new cases.ListAdminGalleriesUseCase(deps).execute()),
  true,
);

/** Lista mídias de uma galeria; URL `/admin/galleries/:id/media`. */
export const adminGalleryMedia = route(async (deps, request) => {
  const galleryId = pathSegmentFromEnd(request, GALLERY_ID_SEGMENT_FROM_END);
  return json(
    await new cases.ListAdminGalleryMediaUseCase(deps).execute({ galleryId }),
  );
}, true);

/** Remove mídias de uma galeria; URL `/admin/galleries/:id/media`. */
export const deleteAdminGalleryMedia = route(async (deps, request) => {
  const galleryId = pathSegmentFromEnd(request, GALLERY_ID_SEGMENT_FROM_END);
  const body = await readJson(request);
  return json(
    await new cases.DeleteGalleryMediaUseCase(deps).execute(
      bodyWithPathId(body, GALLERY_ID_FIELD, galleryId),
    ),
  );
}, true);

/** Exclui uma galeria pelo id na URL (admin). */
export const deleteAdminGallery = route(async (deps, request) => {
  const galleryId = lastPathSegment(request);
  const body = request.body ? await readJson(request) : {};
  return json(await new cases.DeleteGalleryUseCase(deps).execute(bodyWithPathId(body, GALLERY_ID_FIELD, galleryId)));
}, true);

/** Consulta os pedidos e mídias afetados antes de confirmar o arquivamento. */
export const previewAdminGalleryArchive = route(async (deps, request) =>
  json(await new cases.DeleteGalleryUseCase(deps).execute({ galleryId: lastPathSegment(request) }, true)),
true);

/** Altera o status de uma galeria; URL `/admin/galleries/:id/status`. */
export const updateGalleryStatus = route(async (deps, request) => {
  const galleryId = pathSegmentFromEnd(request, GALLERY_ID_SEGMENT_FROM_END);
  const body = await readJson(request);
  return json(
    await new cases.UpdateGalleryStatusUseCase(deps).execute({
      galleryId,
      status: bodyField(body, STATUS_FIELD),
    }),
  );
}, true);

/** Lista fotos públicas de uma galeria. */
export const photos = route(async (deps, request) =>
  json(await new cases.ListPublicGalleryPhotosUseCase(deps).execute(query(request))),
);

/** Detalhes públicos de uma galeria, protegidos por PIN quando privada. */
export const galleryDetails = route(async (deps, request) => {
  const { galleryId, cursor, limit } = query(request);
  return json(
    await new cases.GetGalleryDetailsUseCase(deps).execute(
      {
        galleryId,
        cursor,
        limit,
        pin: galleryPin(request),
      },
      clientIp(request),
    ),
  );
});

/** Lista galerias e álbuns públicos disponíveis na vitrine. */
export const publicGalleries = route(async (deps) =>
  json(await new cases.ListPublicGalleriesUseCase(deps).execute()),
);

function verifyPin(deps: AppContainer, request: Request, body: unknown) {
  const credentials = unlockGalleryInputSchema.omit({ clientKey: true }).parse(body);
  return new cases.UnlockGalleryByPinUseCase(deps).execute({
    ...credentials,
    clientKey: clientIp(request),
  });
}

/** Desbloqueia somente o álbum identificado no link, mediante PIN. */
export const unlock = route(async (deps, request) =>
  json(await verifyPin(deps, request, await readJson(request))),
);

/** Finaliza a seleção de fotos, revalidando o PIN antes do checkout. */
export const checkout = route(async (deps, request) => {
  const body = await readJson(request);
  await enforcePublicWriteRateLimit(request, deps, "gallery-checkout", 10, 600);
  await verifyPin(deps, request, body);
  return json(await new cases.FinalizeSelectionCheckoutUseCase(deps).execute(body));
});

/** Emite URLs assinadas de curta duração para download de originais. */
export const download = route(async (deps, request) =>
  json(
    await new cases.RequestOriginalDownloadUseCase(deps).execute(
      await readJson(request),
      clientIp(request),
    ),
  ),
);
