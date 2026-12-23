import { adminHeaders, post, proposalPinHeader, setupHttpHarness } from "./http-test-helpers";
import { expect, it } from "vitest";
import { PUT as saveContract } from "@/app/api/admin/proposals/[id]/contract/route";
import { PATCH as updateProposal } from "@/app/api/admin/proposals/[id]/route";
import { POST as anonymize } from "@/app/api/admin/anonymize/route";
import { POST as accept } from "@/app/api/proposals/accept/route";
import { ProposalContractUseCase } from "@/application/use-cases/proposals/proposal-contract.use-case";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { aGallery, aProposal, aQuoteRequest } from "../../support/in-memory";

const getHarness = setupHttpHarness();
const proposalUrl = "https://studio.test/api/admin/proposals/proposal-1";

function saveRequest(body: unknown, headers?: HeadersInit) {
  return new Request(`${proposalUrl}/contract`, { method: "PUT", body: JSON.stringify(body), headers });
}

it("persists contract clauses after acceptance without changing the proposal or deposit", async () => {
  const h = getHarness();
  await h.repositories.galleries.save(aGallery({ title: "Álbum da Ana" }));
  h.repositories.quoteRequests.seed(aQuoteRequest({ linkedGalleryId: "gallery-1" }));
  h.repositories.proposals.seed(aProposal({
    status: ProposalStatus.SENT,
    paymentTerms: "Saldo em 2 parcelas",
    serviceDetails: {
      eventLocation: "Local negociado", eventTime: "13:30", introduction: "",
      includedScope: "Cobertura da cerimônia", excludedScope: "",
      previewBusinessDays: null, finalDeliveryBusinessDays: 10, balanceTerms: "Saldo até o evento",
      reschedulingTerms: "A combinar", usageTerms: "",
    },
  }));
  const headers = await adminHeaders();
  const contracts = new ProposalContractUseCase({ ...h.repositories, unitOfWork: h.unitOfWork });
  const body = { clauses: "  Cláusula personalizada.  " };

  expect((await saveContract(saveRequest(body))).status).toBe(401);
  expect((await saveContract(saveRequest(body, headers))).status).toBe(409);
  await expect(contracts.get("proposal-1")).rejects.toThrow("após o aceite");

  const acceptance = { proposalId: "proposal-1", paymentMethod: "PIX", idempotencyKey: "contract-deposit" };
  const accepted = await accept(post(acceptance, proposalPinHeader));
  expect(accepted.status).toBe(200);
  const deposit = await accepted.json();
  const original = await contracts.get("proposal-1");
  expect(original).toMatchObject({
    protocol: "quote-1", publicCode: "PROP-POSAL1", clientPhone: "+5511912345678",
    eventType: "Casamento", eventDate: "2026-09-12T12:00:00.000Z", eventTime: "13:30",
    location: "Local negociado", packageTitle: "Proposta Casamento",
    totalCents: 500000, depositCents: 150000, balanceCents: 350000,
    paymentTerms: "Saldo em 2 parcelas", albumTitle: "Álbum da Ana",
  });
  expect(original.clauses).toContain("Cobertura da cerimônia");

  expect((await saveContract(saveRequest({ clauses: " " }, headers))).status).toBe(400);
  expect((await saveContract(saveRequest({ ...body, depositCents: 1 }, headers))).status).toBe(400);
  const saved = await saveContract(saveRequest(body, headers));
  expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual({ clauses: "Cláusula personalizada." });
  expect(await contracts.get("proposal-1")).toEqual({ ...original, clauses: "Cláusula personalizada." });
  expect((await updateProposal(new Request(proposalUrl, {
    method: "PATCH", headers, body: JSON.stringify({ depositCents: 1 }),
  }))).status).toBe(409);
  expect(await (await accept(post(acceptance, proposalPinHeader))).json()).toEqual({ ...deposit, duplicate: true });
  expect(h.payments.charges).toHaveLength(1);
});

it("removes personal clauses on anonymization and blocks later contract writes", async () => {
  const h = getHarness();
  h.repositories.quoteRequests.seed(aQuoteRequest());
  h.repositories.proposals.seed(aProposal({ status: ProposalStatus.ACCEPTED }));
  const headers = await adminHeaders();

  expect((await saveContract(saveRequest({ clauses: "Texto privado." }, headers))).status).toBe(200);
  expect((await anonymize(post({ quoteRequestId: "quote-1" }, headers))).status).toBe(200);
  expect(await h.repositories.proposals.findContractClauses("proposal-1")).toBeNull();
  expect((await saveContract(saveRequest({ clauses: "Texto privado." }, headers))).status).toBe(404);
  const contracts = new ProposalContractUseCase({ ...h.repositories, unitOfWork: h.unitOfWork });
  await expect(contracts.get("proposal-1")).rejects.toThrow();
});
