import { describe, expect, it, vi } from "vitest";
import { CardDeclinedError, PaymentChargeNotCreatedError } from "@/application/errors/application-error";
import { AcceptProposalAndCreateDepositUseCase } from "@/application/use-cases/proposals/accept-proposal-and-create-deposit.use-case";
import { FinalizeSelectionCheckoutUseCase } from "@/application/use-cases/galleries/finalize-selection-checkout.use-case";
import { PurchasePublicPhotosUseCase } from "@/application/use-cases/public-store/purchase-public-photos.use-case";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { Money } from "@/domain/value-objects/money";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { UpdateQuoteStatusUseCase } from "@/application/use-cases/quotes/update-quote-status.use-case";
import { CounterProposalUseCase } from "@/application/use-cases/proposals/counter-proposal.use-case";
import { aDeliveredGallery, aPhoto, aProposal, aQuoteRequest, createHarness, PROPOSAL_PIN } from "../../../support/in-memory";
import { testCard, testClientIp, testPayer } from "../../../support/checkout-payment";

function latch() {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => { open = resolve; });
  return { wait, open };
}

const deposit = { proposalId: "proposal-1", paymentMethod: "PIX", idempotencyKey: "deposit-key" };
const selection = {
  galleryId: "gallery-1", photoIds: ["photo-1"], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX", idempotencyKey: "selection-key",
};

function publicCheckout() {
  const harness = createHarness();
  harness.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  harness.repositories.galleries.seedPhotos(aPhoto());
  const checkout = new PurchasePublicPhotosUseCase(harness);
  return { harness, checkout, input: { ...selection, downloadToken: "a".repeat(64) } };
}

describe("reserva e conclusão de checkouts", () => {
  it("checks the proposal PIN before quoting and replays without another quote", async () => {
    const h = createHarness();
    const proposal = aProposal({ status: ProposalStatus.SENT, sentAt: h.now() });
    h.repositories.proposals.seed(proposal);
    h.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
    const total = proposal.depositAmount.toCents() + 50;
    const quoteInstallmentTotal = vi.fn().mockResolvedValue(total);
    Object.assign(h.payments, { quoteInstallmentTotal });
    const useCase = new AcceptProposalAndCreateDepositUseCase({ ...h, clientKey: "198.51.100.10" });
    const input = { ...deposit, ...testPayer, paymentMethod: "CREDIT_CARD",
      card: { ...testCard, installments: 2, installmentTotalCents: total } };

    await expect(useCase.execute(input, "ZZZZZZ", testClientIp)).rejects.toMatchObject({ code: "ACCESS_DENIED" });
    expect(quoteInstallmentTotal).not.toHaveBeenCalled();
    await expect(useCase.execute(input, PROPOSAL_PIN, testClientIp)).resolves.toMatchObject({ amountCents: total });
    quoteInstallmentTotal.mockRejectedValue(new Error("unavailable"));
    await expect(useCase.execute(input, PROPOSAL_PIN, testClientIp)).resolves.toMatchObject({ duplicate: true });
    for (let poll = 0; poll < 51; poll += 1) {
      await expect(useCase.recover({ proposalId: proposal.id }, PROPOSAL_PIN)).resolves.toMatchObject({ status: "PENDING" });
    }
    expect(quoteInstallmentTotal).toHaveBeenCalledTimes(1);
  });

  it("rechecks the deposit amount after quoting outside the transaction", async () => {
    const h = createHarness();
    const sent = { status: ProposalStatus.SENT, sentAt: h.now() };
    const proposal = aProposal(sent);
    h.repositories.proposals.seed(proposal);
    const total = proposal.depositAmount.toCents() + 50;
    const quoteInstallmentTotal = vi.fn(async () => {
      await h.unitOfWork.run(({ proposals }) =>
        proposals.save(aProposal({ ...sent, depositAmount: Money.fromCents(total) })),
      );
      return total;
    });
    Object.assign(h.payments, { quoteInstallmentTotal });
    const input = { ...deposit, ...testPayer, paymentMethod: "CREDIT_CARD",
      card: { ...testCard, installments: 2, installmentTotalCents: total } };

    await expect(new AcceptProposalAndCreateDepositUseCase(h).execute(input, PROPOSAL_PIN, testClientIp))
      .rejects.toMatchObject({ code: "INSTALLMENT_QUOTE_CHANGED" });
    expect(h.repositories.orders.all()).toHaveLength(0);
    expect(h.payments.charges).toHaveLength(0);
  });

  it("libera a UnitOfWork durante o Asaas e impede dois sinais simultâneos", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT, linkedProposalId: deposit.proposalId }));
    harness.repositories.proposals.seed(aProposal({ status: ProposalStatus.SENT, sentAt: harness.now() }));
    const useCase = new AcceptProposalAndCreateDepositUseCase(harness);
    const started = latch();
    const unblock = latch();
    const create = harness.payments.createCharge.bind(harness.payments);
    const gateway = vi.spyOn(harness.payments, "createCharge").mockImplementation(async (input) => {
      started.open();
      await unblock.wait;
      return create(input);
    });

    const first = useCase.execute(deposit, PROPOSAL_PIN);
    try {
      await started.wait;
      expect(await harness.unitOfWork.run((tx) =>
        tx.idempotency.get("proposal-deposit", deposit.idempotencyKey),
      )).toMatchObject({ state: "pending" });
      await expect(useCase.execute(deposit, PROPOSAL_PIN)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
      await expect(useCase.execute({ ...deposit, idempotencyKey: "another-deposit-key" }, PROPOSAL_PIN))
        .rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
      await expect(new CounterProposalUseCase(harness).execute({
        publicCode: deposit.proposalId,
        message: "Gostaria de ajustar as horas de cobertura.",
      }, PROPOSAL_PIN)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
      await expect(new UpdateQuoteStatusUseCase(harness).execute({
        quoteRequestId: "quote-1",
        status: QuoteRequestStatus.LOST,
      })).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
      expect(gateway).toHaveBeenCalledTimes(1);
    } finally {
      unblock.open();
    }
    const result = await first;
    expect(await useCase.execute(deposit, PROPOSAL_PIN)).toMatchObject({ orderId: result.orderId, duplicate: true });
    expect(harness.repositories.transactions.all()).toHaveLength(1);
  });

  it("reconcilia resposta perdida sem enviar um segundo POST ao gateway", async () => {
    const { harness, checkout, input } = publicCheckout();
    const create = harness.payments.createCharge.bind(harness.payments);
    const gateway = vi.spyOn(harness.payments, "createCharge").mockImplementationOnce(async (charge) => {
      await create(charge);
      throw new Error("timeout após a criação");
    });
    await expect(checkout.execute(input)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
    expect(harness.repositories.transactions.all()).toHaveLength(0);
    const orderId = harness.repositories.orders.all()[0]!.id;

    const result = await checkout.execute(input);
    expect(result.externalId).toContain(orderId);
    expect(harness.repositories.transactions.all()[0]!.orderId).toBe(orderId);
    expect(gateway).toHaveBeenCalledTimes(1);
  });

  it("não chama o gateway se a reserva do pedido falhar antes do commit", async () => {
    const { harness, checkout, input } = publicCheckout();
    const set = harness.idempotency.set.bind(harness.idempotency);
    vi.spyOn(harness.idempotency, "set").mockImplementation(async (scope, key, value) => {
      await set(scope, key, value);
      if ((value as { state?: string }).state === "pending") throw new Error("falha na reserva");
    });

    await expect(checkout.execute(input)).rejects.toThrow("falha na reserva");
    expect(harness.repositories.orders.all()).toHaveLength(0);
    expect(await harness.idempotency.get("public-store-checkout", input.idempotencyKey)).toBeNull();
    expect(harness.payments.charges).toHaveLength(0);
  });

  it("mantém o POST único enquanto o resultado ambíguo não aparece na consulta", async () => {
    const { harness, checkout, input } = publicCheckout();
    const create = vi.spyOn(harness.payments, "createCharge").mockRejectedValueOnce(new Error("timeout"));
    await expect(checkout.execute(input)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
    await expect(checkout.execute(input)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(harness.repositories.orders.all()).toHaveLength(1);
  });

  it("retoma checkout antigo após consulta vazia com uma única nova criação", async () => {
    const { harness, checkout, input } = publicCheckout();
    const clock = vi.spyOn(Date, "now").mockReturnValue(harness.now().getTime());
    const started = latch();
    const unblock = latch();
    const create = harness.payments.createCharge.bind(harness.payments);
    const gateway = vi.spyOn(harness.payments, "createCharge")
      .mockRejectedValueOnce(new Error("timeout antes da criação"));
    const lookup = vi.spyOn(harness.payments, "findCharge");

    try {
      await expect(checkout.execute(input)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
      const orderId = harness.repositories.orders.all()[0]!.id;

      clock.mockReturnValue(harness.now().getTime() + 5 * 60 * 1000 - 1);
      await expect(checkout.execute(input)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
      expect(gateway).toHaveBeenCalledTimes(1);

      clock.mockReturnValue(harness.now().getTime() + 5 * 60 * 1000);
      gateway.mockImplementationOnce(async (charge) => {
        started.open();
        await unblock.wait;
        return create(charge);
      });
      const retry = checkout.execute(input);
      try {
        await Promise.race([started.wait, retry]);
        await expect(checkout.execute(input)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
        expect(lookup).toHaveBeenCalledWith({ orderId, amountCents: expect.any(Number) });
        expect(gateway).toHaveBeenCalledTimes(2);
        expect(gateway.mock.calls[1]![0]).toEqual(gateway.mock.calls[0]![0]);
      } finally {
        unblock.open();
        await retry;
      }
      expect(await checkout.execute(input)).toMatchObject({
        externalId: expect.stringContaining(orderId),
        duplicate: true,
      });
      expect(harness.repositories.orders.all()).toHaveLength(1);
      expect(harness.repositories.transactions.all()).toHaveLength(1);
    } finally {
      clock.mockRestore();
    }
  });

  it("impede reconciliar uma seleção pendente após expirar a galeria", async () => {
    const harness = createHarness();
    const expiresAt = new Date(harness.now().getTime() + 60_000);
    harness.repositories.galleries.seedGallery(aDeliveredGallery({ includedPhotos: 0, expiresAt }));
    harness.repositories.galleries.seedPhotos(aPhoto());
    const checkout = new FinalizeSelectionCheckoutUseCase(harness);
    const create = vi.spyOn(harness.payments, "createCharge").mockRejectedValueOnce(new Error("timeout"));
    const lookup = vi.spyOn(harness.payments, "findCharge");

    await expect(checkout.execute(selection)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
    harness.clock.date = expiresAt;
    await expect(checkout.execute(selection)).rejects.toMatchObject({
      code: "ACCESS_DENIED",
      message: "Galeria expirada.",
    });
    expect(lookup).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("permite retentar uma rejeição definitiva usando o mesmo pedido", async () => {
    const { harness, checkout, input } = publicCheckout();
    const create = vi.spyOn(harness.payments, "createCharge")
      .mockRejectedValueOnce(new PaymentChargeNotCreatedError());
    await expect(checkout.execute(input)).rejects.toMatchObject({ code: "PAYMENT_CHARGE_NOT_CREATED" });
    const orderId = harness.repositories.orders.all()[0]!.id;
    expect(harness.repositories.orders.all()[0]!.status).toBe(OrderStatus.FAILED);
    await checkout.execute(input);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls.every(([charge]) => charge.orderId === orderId && charge.idempotencyKey === orderId)).toBe(true);
    expect(harness.repositories.orders.all()).toHaveLength(1);
  });

  it("mantém a tentativa ambígua vinculada ao método original sem persistir os dados do cartão", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT, linkedProposalId: deposit.proposalId }));
    harness.repositories.proposals.seed(aProposal({ status: ProposalStatus.SENT, sentAt: harness.now() }));
    const useCase = new AcceptProposalAndCreateDepositUseCase(harness);
    const gateway = vi.spyOn(harness.payments, "createCharge")
      .mockRejectedValue(new Error("timeout"));
    const cardDeposit = { ...deposit, ...testPayer, paymentMethod: "CREDIT_CARD", card: testCard };
    const store = vi.spyOn(harness.idempotency, "set");
    await expect(useCase.execute(cardDeposit, PROPOSAL_PIN, testClientIp)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
    await expect(useCase.execute(cardDeposit, PROPOSAL_PIN, testClientIp)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
    await expect(useCase.execute(deposit, PROPOSAL_PIN)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(gateway).toHaveBeenCalledOnce();
    expect(harness.repositories.orders.all()).toHaveLength(1);
    expect(harness.repositories.transactions.all()).toHaveLength(0);
    const stored = JSON.stringify([store.mock.calls, harness.repositories.orders.all()]);
    expect(stored).not.toContain(testCard.number);
    expect(stored).not.toContain(`"${testCard.ccv}"`);
  });

  it("libera a reserva da proposta após uma rejeição definitiva, mas só aceita um sinal", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT, linkedProposalId: deposit.proposalId }));
    harness.repositories.proposals.seed(aProposal({ status: ProposalStatus.SENT, sentAt: harness.now() }));
    const useCase = new AcceptProposalAndCreateDepositUseCase(harness);
    const create = vi.spyOn(harness.payments, "createCharge")
      .mockRejectedValueOnce(new CardDeclinedError());

    const cardDeposit = { ...deposit, ...testPayer, paymentMethod: "CREDIT_CARD", card: testCard };
    await expect(useCase.execute(cardDeposit, PROPOSAL_PIN, testClientIp)).rejects.toMatchObject({ code: "CARD_DECLINED" });
    await useCase.execute({ ...deposit, idempotencyKey: "another-deposit-key" }, PROPOSAL_PIN);
    await expect(useCase.execute(cardDeposit, PROPOSAL_PIN, testClientIp)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(useCase.recover({ proposalId: deposit.proposalId }, PROPOSAL_PIN)).resolves.toMatchObject({ status: "PENDING" });
    expect(create).toHaveBeenCalledTimes(2);
    expect(harness.payments.charges).toHaveLength(1);
    expect(harness.repositories.transactions.all()).toHaveLength(1);
  });

  it("faz rollback da transação pública se o resultado idempotente falhar", async () => {
    const { harness, checkout, input } = publicCheckout();
    const set = harness.idempotency.set.bind(harness.idempotency);
    vi.spyOn(harness.idempotency, "set").mockImplementation(async (scope, key, value) => {
      await set(scope, key, value);
      if ((value as { state?: string }).state === "finished") throw new Error("falha ao gravar resultado");
    });
    await expect(checkout.execute(input)).rejects.toThrow("falha ao gravar resultado");
    expect(harness.repositories.transactions.all()).toHaveLength(0);
    expect(harness.repositories.galleries.allPhotos()[0]!.selected).toBe(false);
    expect(await harness.idempotency.get("public-store-checkout", input.idempotencyKey))
      .toMatchObject({ state: "pending" });

    vi.restoreAllMocks();
    expect(await checkout.execute(input)).toMatchObject({ duplicate: false });
    expect(await checkout.execute(input)).toMatchObject({ duplicate: true });
    expect(harness.payments.charges).toHaveLength(1);
    expect(harness.repositories.transactions.all()).toHaveLength(1);
  });

  it("grava a seleção gratuita com o resultado idempotente no mesmo rollback", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aDeliveredGallery({ includedPhotos: 1 }));
    harness.repositories.galleries.seedPhotos(aPhoto());
    const checkout = new FinalizeSelectionCheckoutUseCase(harness);
    const set = harness.idempotency.set.bind(harness.idempotency);
    vi.spyOn(harness.idempotency, "set").mockImplementationOnce(async (scope, key, value) => {
      await set(scope, key, value);
      throw new Error("rollback");
    });
    await expect(checkout.execute(selection)).rejects.toThrow("rollback");
    expect(harness.repositories.galleries.allPhotos()[0]!.selected).toBe(false);
    expect(await harness.idempotency.get("gallery-selection-checkout", selection.idempotencyKey)).toBeNull();
    expect(await checkout.execute(selection)).toMatchObject({ requiresPayment: false, duplicate: false });
    expect(harness.payments.charges).toHaveLength(0);
  });
});
