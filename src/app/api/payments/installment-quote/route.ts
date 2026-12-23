import { QuoteInstallmentUseCase } from "@/application/use-cases/billing/quote-installment.use-case";
import { cardCheckoutIp } from "@/presentation/http/card-checkout-request";
import { route } from "@/presentation/http/http-utils";
import { json, readJson } from "@/presentation/http/responses";

export const POST = route(async (deps, request) => {
  const body = await readJson(request, 1024);
  await cardCheckoutIp(request, body, deps, true);
  return json(await new QuoteInstallmentUseCase(deps).execute(body));
});
