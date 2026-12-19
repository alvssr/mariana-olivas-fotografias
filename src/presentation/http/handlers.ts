import { ListMonthlyAvailabilityUseCase } from "@/application/use-cases/availability/list-monthly-availability.use-case";
import * as cases from "@/application/use-cases";
import { unlockGalleryInputSchema } from "@/application/dtos";
import { getContainer, type AppContainer } from "@/infrastructure/composition/container";
import { ADMIN_SESSION_COOKIE } from "./admin-session";
import { InvalidJsonError, UnauthorizedError } from "./http-error";
import { handle, json, readJson } from "./responses";

type Action = (deps: AppContainer, request: Request) => Promise<Response>;

function adminCredential(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (header) return header;
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === ADMIN_SESSION_COOKIE) {
      const raw = rest.join("=");
      let token = raw;
      try {
        token = decodeURIComponent(raw);
      } catch {
        token = raw;
      }
      return token ? `Bearer ${token}` : null;
    }
  }
  return null;
}

function route(action: Action, admin = false) {
  return async (request: Request) => {
    const deps = getContainer();
    return handle(async () => {
      if (admin && !(await deps.adminAuth.isAuthorized(adminCredential(request)))) {
        throw new UnauthorizedError();
      }
      return action(deps, request);
    }, deps.logger);
  };
}

// Cada execute valida o DTO bruto, inclusive as transformações de datas.
type Command = new (deps: AppContainer) => { execute(input: unknown): Promise<unknown> };

function command(UseCase: Command, admin = false, status = 200) {
  return route(async (deps, request) =>
    json(await new UseCase(deps).execute(await readJson(request)), status), admin);
}

export const quote = command(cases.CreateQuoteRequestUseCase, false, 201);
export const status = command(cases.UpdateQuoteStatusUseCase, true);
export const proposal = command(cases.CreateProposalUseCase, true, 201);
export const sendProposal = command(cases.SendProposalUseCase, true);
function proposalPin(request: Request): string | undefined {
  return request.headers.get("x-proposal-pin") ?? undefined;
}

export const accept = route(async (deps, request) =>
  json(await new cases.AcceptProposalAndCreateDepositUseCase(deps).execute(await readJson(request), proposalPin(request))));
export const counterProposal = route(async (deps, request) =>
  json(await new cases.CounterProposalUseCase(deps).execute(await readJson(request), proposalPin(request))));
export const declineProposal = route(async (deps, request) =>
  json(await new cases.DeclineProposalUseCase(deps).execute(await readJson(request), proposalPin(request))));

export const adminProposals = route(async (deps) =>
  json(await new cases.ListAdminProposalsUseCase(deps).execute()), true);

export const updateProposal = route(async (deps, request) => {
  const proposalId = lastPathSegment(request);
  const body = await readJson(request);
  const payload =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  return json(
    await new cases.UpdateProposalUseCase(deps).execute({
      ...payload,
      proposalId,
    }),
  );
}, true);
export const purchase = command(cases.PurchasePublicPhotosUseCase);
export const uploads = command(cases.RequestPhotoUploadBatchUseCase, true);
export const derivatives = command(cases.ProcessPhotoDerivativesUseCase, true);
export const anonymize = command(cases.AnonymizeCustomerDataUseCase, true);
export const createGallery = command(cases.CreateGalleryUseCase, true, 201);

function lastPathSegment(request: Request): string {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const raw = segments[segments.length - 1] ?? "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export const updateGallery = route(async (deps, request) => {
  const galleryId = lastPathSegment(request);
  const body = await readJson(request);
  const payload =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  return json(
    await new cases.UpdateGalleryUseCase(deps).execute({
      ...payload,
      galleryId,
    }),
  );
}, true);

export const listQuotes = route(async (deps) =>
  json(await new cases.ListQuoteRequestsUseCase(deps).execute()), true);

export const adminGalleries = route(async (deps) =>
  json(await new cases.ListAdminGalleriesUseCase(deps).execute()), true);

export const adminGalleryMedia = route(async (deps, request) => {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const galleryId = decodeURIComponent(segments[segments.length - 2] ?? "");
  return json(await new cases.ListAdminGalleryMediaUseCase(deps).execute({ galleryId }));
}, true);

export const deleteAdminGalleryMedia = route(async (deps, request) => {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const galleryId = decodeURIComponent(segments[segments.length - 2] ?? "");
  const body = await readJson(request);
  const payload = typeof body === "object" && body !== null
    ? body as Record<string, unknown>
    : {};
  return json(await new cases.DeleteGalleryMediaUseCase(deps).execute({
    ...payload,
    galleryId,
  }));
}, true);

export const deleteAdminGallery = route(async (deps, request) => {
  const galleryId = lastPathSegment(request);
  return json(
    await new cases.DeleteGalleryUseCase(deps).execute({ galleryId }),
  );
}, true);

export const updateGalleryStatus = route(async (deps, request) => {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const rawId = segments[segments.length - 2] ?? "";
  let galleryId = rawId;
  try {
    galleryId = decodeURIComponent(rawId);
  } catch {
    galleryId = rawId;
  }
  const body = await readJson(request);
  const status =
    typeof body === "object" && body !== null && "status" in body
      ? (body as { status?: unknown }).status
      : undefined;
  return json(
    await new cases.UpdateGalleryStatusUseCase(deps).execute({
      galleryId,
      status,
    }),
  );
}, true);

function query(request: Request) {
  return Object.fromEntries(new URL(request.url).searchParams);
}

export const photos = route(async (deps, request) =>
  json(await new cases.ListPublicGalleryPhotosUseCase(deps).execute(query(request))));

export const galleryDetails = route(async (deps, request) => {
  const { galleryId, cursor, limit } = query(request);
  const pin = request.headers.get("x-gallery-pin") ?? undefined;
  return json(
    await new cases.GetGalleryDetailsUseCase(deps).execute({ galleryId, cursor, limit, pin }),
  );
});

export const publicGalleries = route(async (deps) =>
  json(await new cases.ListPublicGalleriesUseCase(deps).execute()));

export const monthlyAvailability = route(async (deps, request) =>
  json(await new ListMonthlyAvailabilityUseCase(deps.availability).execute(query(request).month)));

export const portfolio = route(async (deps, request) =>
  json(await new cases.ListPublishedPortfolioUseCase(deps).execute(query(request))));

export const portfolioCollections = route(async (deps) =>
  json(await new cases.ListPublishedPortfolioCollectionsUseCase(deps).execute()));

export const contentUploads = command(
  cases.RequestContentImageUploadUseCase,
  true,
);

export const adminPortfolio = route(async (deps) =>
  json(await new cases.ListAdminPortfolioUseCase(deps).execute()), true);

export const createPortfolioItem = command(
  cases.CreatePortfolioItemUseCase,
  true,
  201,
);

export const updatePortfolioItem = route(async (deps, request) => {
  const itemId = lastPathSegment(request);
  const body = await readJson(request);
  const payload =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  return json(
    await new cases.UpdatePortfolioItemUseCase(deps).execute({
      ...payload,
      itemId,
    }),
  );
}, true);

export const deletePortfolioItem = route(async (deps, request) => {
  const itemId = lastPathSegment(request);
  return json(
    await new cases.DeletePortfolioItemUseCase(deps).execute({ itemId }),
  );
}, true);

export const adminPortfolioCollections = route(async (deps) =>
  json(await new cases.ListAdminPortfolioCollectionsUseCase(deps).execute()), true);

export const createPortfolioCollection = command(
  cases.CreatePortfolioCollectionUseCase,
  true,
  201,
);

export const updatePortfolioCollection = route(async (deps, request) => {
  const collectionId = lastPathSegment(request);
  const body = await readJson(request);
  const payload =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  return json(
    await new cases.UpdatePortfolioCollectionUseCase(deps).execute({
      ...payload,
      collectionId,
    }),
  );
}, true);

export const deletePortfolioCollection = route(async (deps, request) => {
  const collectionId = lastPathSegment(request);
  return json(
    await new cases.DeletePortfolioCollectionUseCase(deps).execute({
      collectionId,
    }),
  );
}, true);

export const publicSiteContent = route(async (deps) =>
  json(await new cases.GetPublicSiteContentUseCase(deps).execute()));

export const adminSiteContent = route(async (deps) =>
  json(await new cases.GetAdminSiteContentUseCase(deps).execute()), true);

export const updateSiteContent = command(cases.UpdateSiteContentUseCase, true);

export const adminTestimonials = route(async (deps) =>
  json(await new cases.ListAdminTestimonialsUseCase(deps).execute()), true);

export const publicTestimonials = route(async (deps, request) =>
  json(await new cases.ListPublishedTestimonialsUseCase(deps).execute(query(request))));

export const createTestimonial = command(
  cases.CreateTestimonialUseCase,
  true,
  201,
);

export const updateTestimonial = route(async (deps, request) => {
  const testimonialId = lastPathSegment(request);
  const body = await readJson(request);
  const payload =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  return json(
    await new cases.UpdateTestimonialUseCase(deps).execute({
      ...payload,
      testimonialId,
    }),
  );
}, true);

export const deleteTestimonial = route(async (deps, request) => {
  const testimonialId = lastPathSegment(request);
  return json(
    await new cases.DeleteTestimonialUseCase(deps).execute({ testimonialId }),
  );
}, true);

export const proposalDetails = route(async (deps, request) => {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const rawId = segments[segments.length - 1] ?? "";
  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    id = rawId;
  }
  const credential = adminCredential(request);
  const admin = credential !== null && await deps.adminAuth.isAuthorized(credential);
  return json(await new cases.GetProposalUseCase(deps).execute({ id }, { admin, pin: proposalPin(request) }));
});

export const dashboard = route(async (deps, request) => {
  const result = await new cases.GetFinancialDashboardUseCase(deps).execute(query(request));
  if (result.format === "json") return json(result.dashboard);
  return new Response(result.csv, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "X-Export-Limit": String(result.limit),
      "X-Export-Truncated": String(result.truncated),
      "X-Export-Limit-Reached": String(result.limitReached),
    },
  });
}, true);

function verifyPin(deps: AppContainer, body: unknown) {
  // Limite compartilhado por galeria, sem confiar em IP ou chave enviados pelo cliente.
  const credentials = unlockGalleryInputSchema.omit({ clientKey: true }).parse(body);
  return new cases.UnlockGalleryByPinUseCase(deps).execute({ ...credentials, clientKey: "http" });
}

export const unlock = route(async (deps, request) => {
  const body = await readJson(request);
  if (typeof body === "object" && body !== null && "eventName" in body) {
    return json(await new cases.UnlockGalleryByPinUseCase(deps).executeByEventName(body));
  }
  return json(await verifyPin(deps, body));
});

export const checkout = route(async (deps, request) => {
  const body = await readJson(request);
  await verifyPin(deps, body);
  return json(await new cases.FinalizeSelectionCheckoutUseCase(deps).execute(body));
});

export const download = route(async (deps, request) => {
  return json(await new cases.RequestOriginalDownloadUseCase(deps).execute(await readJson(request)));
});

export const webhook = route(async (deps, request) => {
  const rawBody = await request.text();
  const headers = Object.fromEntries(request.headers);
  if (!(await deps.webhookVerifier.verify({ rawBody, headers }))) throw new UnauthorizedError();
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new InvalidJsonError();
  }
  const event = deps.webhookMapper.normalize(payload);
  if (event === null) return json({ ignored: true });
  return json(await new cases.HandlePaymentWebhookUseCase(deps).execute(event));
});
