import * as cases from "@/application/use-cases";
import { PORTFOLIO_ITEM_JSON_MAX_BYTES } from "@/application/dtos/content";
import {
  bodyWithPathId,
  command,
  lastPathSegment,
  query,
  route,
} from "./http-utils";
import { json, readJson } from "./responses";

const ITEM_ID_FIELD = "itemId";
const COLLECTION_ID_FIELD = "collectionId";
const TESTIMONIAL_ID_FIELD = "testimonialId";

/** Lista itens publicados do portfólio com filtros de query. */
export const portfolio = route(async (deps, request) =>
  json(await new cases.ListPublishedPortfolioUseCase(deps).execute(query(request))),
);

/** Lista coleções publicadas do portfólio. */
export const portfolioCollections = route(async (deps) =>
  json(await new cases.ListPublishedPortfolioCollectionsUseCase(deps).execute()),
);

/** Solicita upload de imagem editorial para o bucket privado (admin). */
export const contentUploads = command(cases.RequestContentImageUploadUseCase, true);

/** Lista itens do portfólio no painel administrativo (admin). */
export const adminPortfolio = route(
  async (deps) => json(await new cases.ListAdminPortfolioUseCase(deps).execute()),
  true,
);

/** Cria item de portfólio (admin, HTTP 201). */
export const createPortfolioItem = route(async (deps, request) =>
  json(await new cases.CreatePortfolioItemUseCase(deps).execute(
    await readJson(request, PORTFOLIO_ITEM_JSON_MAX_BYTES),
  ), 201),
true);

/** Atualiza item de portfólio pelo id na URL (admin). */
export const updatePortfolioItem = route(async (deps, request) => {
  const itemId = lastPathSegment(request);
  const body = await readJson(request, PORTFOLIO_ITEM_JSON_MAX_BYTES);
  return json(
    await new cases.UpdatePortfolioItemUseCase(deps).execute(
      bodyWithPathId(body, ITEM_ID_FIELD, itemId),
    ),
  );
}, true);

/** Remove item de portfólio pelo id na URL (admin). */
export const deletePortfolioItem = route(async (deps, request) => {
  const itemId = lastPathSegment(request);
  return json(await new cases.DeletePortfolioItemUseCase(deps).execute({ itemId }));
}, true);

/** Lista coleções do portfólio no painel administrativo (admin). */
export const adminPortfolioCollections = route(
  async (deps) =>
    json(await new cases.ListAdminPortfolioCollectionsUseCase(deps).execute()),
  true,
);

/** Cria coleção de portfólio (admin, HTTP 201). */
export const createPortfolioCollection = command(
  cases.CreatePortfolioCollectionUseCase,
  true,
  201,
);

/** Atualiza coleção de portfólio pelo id na URL (admin). */
export const updatePortfolioCollection = route(async (deps, request) => {
  const collectionId = lastPathSegment(request);
  const body = await readJson(request);
  return json(
    await new cases.UpdatePortfolioCollectionUseCase(deps).execute(
      bodyWithPathId(body, COLLECTION_ID_FIELD, collectionId),
    ),
  );
}, true);

/** Remove coleção de portfólio pelo id na URL (admin). */
export const deletePortfolioCollection = route(async (deps, request) => {
  const collectionId = lastPathSegment(request);
  return json(
    await new cases.DeletePortfolioCollectionUseCase(deps).execute({ collectionId }),
  );
}, true);

/** Conteúdo editorial público do site. */
export const publicSiteContent = route(async (deps) =>
  json(await new cases.GetPublicSiteContentUseCase(deps).execute()),
);

/** Conteúdo editorial completo para edição no painel (admin). */
export const adminSiteContent = route(
  async (deps) => json(await new cases.GetAdminSiteContentUseCase(deps).execute()),
  true,
);

/** Atualiza o conteúdo editorial do site (admin). */
export const updateSiteContent = command(cases.UpdateSiteContentUseCase, true);

/** Lista depoimentos no painel administrativo (admin). */
export const adminTestimonials = route(
  async (deps) => json(await new cases.ListAdminTestimonialsUseCase(deps).execute()),
  true,
);

/** Lista depoimentos publicados para a vitrine pública. */
export const publicTestimonials = route(async (deps, request) =>
  json(await new cases.ListPublishedTestimonialsUseCase(deps).execute(query(request))),
);

/** Cria depoimento (admin, HTTP 201). */
export const createTestimonial = command(cases.CreateTestimonialUseCase, true, 201);

/** Atualiza depoimento pelo id na URL (admin). */
export const updateTestimonial = route(async (deps, request) => {
  const testimonialId = lastPathSegment(request);
  const body = await readJson(request);
  return json(
    await new cases.UpdateTestimonialUseCase(deps).execute(
      bodyWithPathId(body, TESTIMONIAL_ID_FIELD, testimonialId),
    ),
  );
}, true);

/** Remove depoimento pelo id na URL (admin). */
export const deleteTestimonial = route(async (deps, request) => {
  const testimonialId = lastPathSegment(request);
  return json(
    await new cases.DeleteTestimonialUseCase(deps).execute({ testimonialId }),
  );
}, true);
