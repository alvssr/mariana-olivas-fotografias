import { ProposalContractUseCase } from "@/application/use-cases/proposals/proposal-contract.use-case";
import { bodyWithPathId, pathSegmentFromEnd, route } from "@/presentation/http/http-utils";
import { json, readJson } from "@/presentation/http/responses";

export const PUT = route(async (deps, request) => {
  const input = bodyWithPathId(await readJson(request), "proposalId", pathSegmentFromEnd(request, 2));
  return json(await new ProposalContractUseCase(deps).save(input));
}, true);
