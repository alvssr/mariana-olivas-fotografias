import * as cases from "@/application/use-cases";
import { requestOriginalDownloadInputSchema, unlockGalleryInputSchema } from "@/application/dtos";
import { getContainer, type AppContainer } from "@/infrastructure/composition/container";
import { InvalidJsonError, UnauthorizedError } from "./http-error";
import { handle, json, readJson } from "./responses";

type Action = (deps: AppContainer, request: Request) => Promise<Response>;

function route(action: Action, admin = false) {
  return async (request: Request) => {
    const deps = getContainer();
    return handle(async () => {
      if (admin && !(await deps.adminAuth.isAuthorized(request.headers.get("authorization")))) {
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
export const accept = command(cases.AcceptProposalAndCreateDepositUseCase);
export const purchase = command(cases.PurchasePublicPhotosUseCase);
export const uploads = command(cases.RequestPhotoUploadBatchUseCase, true);
export const derivatives = command(cases.ProcessPhotoDerivativesUseCase, true);
export const anonymize = command(cases.AnonymizeCustomerDataUseCase, true);

function query(request: Request) {
  return Object.fromEntries(new URL(request.url).searchParams);
}

export const photos = route(async (deps, request) =>
  json(await new cases.ListPublicGalleryPhotosUseCase(deps).execute(query(request))));

export const galleryDetails = route(async (deps, request) => {
  const params = query(request);
  const headerPin = request.headers.get("x-gallery-pin");
  return json(
    await new cases.GetGalleryDetailsUseCase(deps).execute(
      headerPin ? { ...params, pin: headerPin } : params,
    ),
  );
});

export const publicGalleries = route(async (deps) =>
  json(await new cases.ListPublicGalleriesUseCase(deps).execute()));

export const portfolio = route(async (deps, request) =>
  json(await new cases.ListPublishedPortfolioUseCase(deps).execute(query(request))));

export const proposalDetails = route(async (deps, request) => {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  const rawId = segments[segments.length - 1] ?? "";
  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    id = rawId;
  }
  return json(await new cases.GetProposalUseCase(deps).execute({ id }));
});

export const dashboard = route(async (deps, request) => {
  const result = await new cases.GetFinancialDashboardUseCase(deps).execute(query(request));
  if (result.format === "json") return json(result.dashboard);
  return new Response(result.csv, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
    },
  });
}, true);

function verifyPin(deps: AppContainer, body: unknown) {
  // Limite compartilhado por galeria, sem confiar em IP ou chave enviados pelo cliente.
  const credentials = unlockGalleryInputSchema.omit({ clientKey: true }).parse(body);
  return new cases.UnlockGalleryByPinUseCase(deps).execute({ ...credentials, clientKey: "http" });
}

export const unlock = route(async (deps, request) =>
  json(await verifyPin(deps, await readJson(request))));

export const checkout = route(async (deps, request) => {
  const body = await readJson(request);
  await verifyPin(deps, body);
  return json(await new cases.FinalizeSelectionCheckoutUseCase(deps).execute(body));
});

export const download = route(async (deps, request) => {
  const input = requestOriginalDownloadInputSchema.parse(await readJson(request));
  if (input.pin) await verifyPin(deps, input);
  return json(await new cases.RequestOriginalDownloadUseCase(deps).execute(input));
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
