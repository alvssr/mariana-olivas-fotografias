import * as cases from "@/application/use-cases";
import { orderDeliveryPath } from "@/application/dtos/cart";
import { AdminOrderDetailsUseCase } from "@/application/use-cases/admin/admin-order-details.use-case";
import { UnauthorizedError } from "./http-error";
import { adminCredential, query, route } from "./http-utils";
import { empty, json, readJson } from "./responses";

const NO_STORE_CACHE_CONTROL = "no-store";
const CSV_CONTENT_TYPE = "text/csv; charset=utf-8";

/** Dashboard financeiro (JSON) e extrato CSV com cabeçalhos de exportação (admin). */
export const dashboard = route(async (deps, request) => {
  const result = await new cases.GetFinancialDashboardUseCase(deps).execute(
    query(request),
  );
  if (result.format === "json") return json(result.dashboard);
  return new Response(result.csv, {
    headers: {
      "Cache-Control": NO_STORE_CACHE_CONTROL,
      "Content-Type": CSV_CONTENT_TYPE,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "X-Export-Limit": String(result.limit),
      "X-Export-Truncated": String(result.truncated),
      "X-Export-Limit-Reached": String(result.limitReached),
    },
  });
}, true);

/** Registra a conciliação com a identidade verificada no servidor. */
export const overrideOrderStatus = route(async (deps, request) => {
  const subject = await deps.adminAuth.getAuthorizedSubject(adminCredential(request));
  if (!subject) throw new UnauthorizedError();

  await new cases.HandlePaymentWebhookUseCase(deps).executeManual(await readJson(request), subject);
  return empty();
});

/** Detalhes solicitados sob demanda, sem acrescentar dados pessoais ao extrato. */
export const orderDetails = route(async (deps, request) => {
  const input = query(request);
  const order = new AdminOrderDetailsUseCase(deps);
  return json(input.photoId === undefined ? await order.execute(input) : await order.download(input));
}, true);

/** Emite o acesso da compra liquidada para e-mail ou compartilhamento pelo Admin. */
export const resendOrderDelivery = route(async (deps, request) => {
  const token = await new AdminOrderDetailsUseCase(deps).deliver(await readJson(request));
  return token ? json({ path: orderDeliveryPath(token) }) : empty();
}, true);
