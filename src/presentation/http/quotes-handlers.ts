import { ListMonthlyAvailabilityUseCase } from "@/application/use-cases/availability/list-monthly-availability.use-case";
import { LinkQuoteAlbumUseCase } from "@/application/use-cases/admin/link-quote-album.use-case";
import * as cases from "@/application/use-cases";
import { command, query, route } from "./http-utils";
import { json } from "./responses";

/** Cria uma solicitação de orçamento pública (HTTP 201). */
export const quote = command(cases.CreateQuoteRequestUseCase, false, 201);

/** Atualiza o status de um orçamento no CRM (admin). */
export const status = command(cases.UpdateQuoteStatusUseCase, true);

/** Vincula um álbum privado ao card ganho (admin). */
export const linkQuoteAlbum = command(LinkQuoteAlbumUseCase, true);

/** Lista as solicitações de orçamento para o CRM (admin). */
export const listQuotes = route(
  async (deps) => json(await new cases.ListQuoteRequestsUseCase(deps).execute()),
  true,
);

/** Consulta a agenda pública de disponibilidade para um mês (YYYY-MM). */
export const monthlyAvailability = route(async (deps, request) =>
  json(
    await new ListMonthlyAvailabilityUseCase(deps.availability).execute(
      query(request).month,
    ),
  ),
);
