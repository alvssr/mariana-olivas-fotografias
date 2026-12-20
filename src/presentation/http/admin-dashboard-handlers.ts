import * as cases from "@/application/use-cases";
import { query, route } from "./http-utils";
import { json } from "./responses";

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
