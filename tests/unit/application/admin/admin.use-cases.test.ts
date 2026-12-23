import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { OrderItem } from "@/domain/entities/order-item";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { InvalidStateTransitionError } from "@/domain/errors/domain-error";
import { Email } from "@/domain/value-objects/email";
import { Money } from "@/domain/value-objects/money";
import { InvalidUploadError } from "@/application/errors/application-error";
import { GetFinancialDashboardUseCase } from "@/application/use-cases/admin/get-financial-dashboard.use-case";
import { RequestPhotoUploadBatchUseCase } from "@/application/use-cases/admin/request-photo-upload-batch.use-case";
import { ProcessPhotoDerivativesUseCase } from "@/application/use-cases/admin/process-photo-derivatives.use-case";
import { AnonymizeCustomerDataUseCase } from "@/application/use-cases/admin/anonymize-customer-data.use-case";
import { CreateGalleryUseCase } from "@/application/use-cases/admin/create-gallery.use-case";
import { ListAdminGalleriesUseCase } from "@/application/use-cases/admin/list-admin-galleries.use-case";
import { ListQuoteRequestsUseCase } from "@/application/use-cases/admin/list-quote-requests.use-case";
import { UpdateGalleryStatusUseCase } from "@/application/use-cases/admin/update-gallery-status.use-case";
import {
  FIXED_NOW,
  aGallery,
  anOrder,
  aPaidOrder,
  aPhoto,
  aQuoteRequest,
  aTransaction,
  createHarness,
} from "../../../support/in-memory";

describe("GetFinancialDashboardUseCase", () => {
  function setup() {
    const harness = createHarness();
    harness.repositories.orders.seed(
      aPaidOrder({ id: "order-paid" }),
      anOrder({
        id: "order-pending",
        items: [
          OrderItem.create({
            id: "pending-item",
            description: "Pacote",
            unitPrice: Money.fromCents(1000),
            quantity: 3,
          }),
        ],
      }),
    );
    const refunded = aTransaction({
      id: "tx-refunded",
      orderId: "order-paid",
      amount: Money.fromCents(1000),
      externalId: "pay_refund",
    });
    refunded.markPaid();
    refunded.refund();
    harness.repositories.transactions.seed(refunded);
    const useCase = new GetFinancialDashboardUseCase({
      orders: harness.repositories.orders,
      transactions: harness.repositories.transactions,
      logger: harness.logger,
      now: harness.now,
    });
    return { harness, useCase };
  }

  it("calcula KPIs brutos, líquidos, saldo, ticket médio e evolução mensal", async () => {
    const { harness, useCase } = setup();
    const listOrders = vi.spyOn(harness.repositories.orders, "list");
    const listTransactions = vi.spyOn(harness.repositories.transactions, "list");
    const listStatement = vi.spyOn(
      harness.repositories.transactions,
      "listStatement",
    );

    const output = await useCase.execute({ format: "json" });
    expect(listOrders).not.toHaveBeenCalled();
    expect(listTransactions).not.toHaveBeenCalled();
    expect(listStatement).toHaveBeenCalledTimes(1);
    expect(listStatement).toHaveBeenCalledWith(
      expect.objectContaining({ limit: expect.any(Number) }),
    );
    if (output.format !== "json") throw new Error("formato inesperado");

    expect(output.dashboard.grossRevenueCents).toBe(5000);
    expect(output.dashboard.refundedCents).toBe(1000);
    expect(output.dashboard.netRevenueCents).toBe(4000);
    expect(output.dashboard.availableBalanceCents).toBe(4000);
    expect(output.dashboard.receivableCents).toBe(3000);
    expect(output.dashboard.averageTicketCents).toBe(5000);
    expect(output.dashboard.paidOrders).toBe(1);
    expect(output.dashboard.revenueByOrigin).toEqual([
      { origin: OrderType.EXTRA_PHOTOS, orders: 1, grossCents: 5000 },
    ]);
    expect(output.dashboard.monthlyNetRevenue).toHaveLength(6);
    expect(output.dashboard.monthlyNetRevenue.at(-1)).toEqual({
      month: "2026-05",
      netCents: 4000,
      netFormatted: "R$ 40,00",
    });
    expect(output.dashboard.statement).toEqual([
      {
        id: "tx-refunded",
        orderId: "order-paid",
        createdAt: FIXED_NOW.toISOString(),
        origin: OrderType.EXTRA_PHOTOS,
        method: PaymentMethod.PIX,
        status: TransactionStatus.REFUNDED,
        disputed: false,
        canOverrideStatus: false,
        amountCents: 1000,
        amountFormatted: "R$ 10,00",
      },
    ]);
  });

  it("exporta extrato CSV", async () => {
    const { harness, useCase } = setup();
    const summarize = vi.spyOn(harness.repositories.orders, "summarizeForDashboard");
    const sumRefunded = vi.spyOn(harness.repositories.transactions, "sumRefundedCents");

    const output = await useCase.execute({ format: "csv" });
    expect(summarize).not.toHaveBeenCalled();
    expect(sumRefunded).not.toHaveBeenCalled();
    if (output.format !== "csv") throw new Error("formato inesperado");

    expect(output.csv.split("\n")[0]).toBe(
      "data,pedido,tipo,status,metodo,valor_centavos,transacao_externa",
    );
    expect(output.csv).toContain("pay_refund");
  });

  it("filtra extrato e CSV por status, método e origem", async () => {
    const { harness, useCase } = setup();
    const packageOrder = aPaidOrder({
      id: "order-package",
      type: OrderType.PACKAGE,
    });
    harness.repositories.orders.seed(packageOrder);
    const cardTransaction = aTransaction({
      id: "tx-card",
      orderId: "order-package",
      amount: Money.fromCents(3000),
      method: PaymentMethod.CREDIT_CARD,
      externalId: "pay_card",
    });
    cardTransaction.markPaid(FIXED_NOW);
    harness.repositories.transactions.seed(cardTransaction);

    const filters = {
      status: TransactionStatus.PAID,
      method: PaymentMethod.CREDIT_CARD,
      origin: OrderType.PACKAGE,
    };

    const csv = await useCase.execute({ format: "csv", ...filters });
    if (csv.format !== "csv") throw new Error("formato inesperado");
    const lines = csv.csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("order-package");
    expect(lines[1]).toContain("PACKAGE");
    expect(lines[1]).toContain("PAID");
    expect(lines[1]).toContain("CREDIT_CARD");
    expect(lines[1]).toContain("pay_card");
    expect(csv.csv).not.toContain("pay_refund");

    const json = await useCase.execute({ format: "json", ...filters });
    if (json.format !== "json") throw new Error("formato inesperado");
    expect(json.dashboard.statement).toHaveLength(1);
    expect(json.dashboard.statement[0]).toMatchObject({
      id: "tx-card",
      orderId: "order-package",
      origin: OrderType.PACKAGE,
      method: PaymentMethod.CREDIT_CARD,
      status: TransactionStatus.PAID,
      amountCents: 3000,
    });
  });

  it("mantém transações no extrato e CSV quando a data do pedido diverge do período", async () => {
    const { harness, useCase } = setup();
    const outside = new Date("2025-01-01T12:00:00.000Z");
    harness.repositories.orders.seed(
      aPaidOrder({
        id: "order-package-old",
        type: OrderType.PACKAGE,
        createdAt: outside,
      }),
      aPaidOrder({
        id: "order-album-old",
        type: OrderType.ALBUM,
        createdAt: outside,
      }),
    );
    const card = aTransaction({
      id: "tx-package",
      orderId: "order-package-old",
      amount: Money.fromCents(3000),
      method: PaymentMethod.CREDIT_CARD,
      externalId: "pay_package",
    });
    card.markPaid(FIXED_NOW);
    const pix = aTransaction({
      id: "tx-album",
      orderId: "order-album-old",
      amount: Money.fromCents(2000),
      method: PaymentMethod.PIX,
      externalId: "pay_album",
    });
    pix.markPaid(FIXED_NOW);
    harness.repositories.transactions.seed(card, pix);

    const period = {
      from: new Date(FIXED_NOW.getTime() - 60_000).toISOString(),
      to: new Date(FIXED_NOW.getTime() + 60_000).toISOString(),
      origin: OrderType.PACKAGE,
    };

    const csv = await useCase.execute({ format: "csv", ...period });
    if (csv.format !== "csv") throw new Error("formato inesperado");
    expect(csv.csv).toContain("pay_package");
    expect(csv.csv).toContain("PACKAGE");
    expect(csv.csv).not.toContain("pay_album");

    const json = await useCase.execute({ format: "json", ...period });
    if (json.format !== "json") throw new Error("formato inesperado");
    expect(json.dashboard.statement).toHaveLength(1);
    expect(json.dashboard.statement[0]).toMatchObject({
      id: "tx-package",
      orderId: "order-package-old",
      origin: OrderType.PACKAGE,
    });
  });

  it("preserva saldo mensal negativo na evolução de receita", async () => {
    const harness = createHarness();
    const useCase = new GetFinancialDashboardUseCase({
      orders: harness.repositories.orders,
      transactions: harness.repositories.transactions,
      logger: harness.logger,
      now: harness.now,
    });
    const aprilOrder = anOrder({ id: "order-april" });
    aprilOrder.requestPayment(PaymentMethod.PIX);
    aprilOrder.confirmPayment(new Date("2026-04-15T12:00:00.000Z"));
    harness.repositories.orders.seed(aprilOrder);
    const refund = aTransaction({
      id: "tx-refund-may",
      orderId: "order-april",
      amount: Money.fromCents(6000),
      externalId: "pay_refund_may",
    });
    refund.markPaid(FIXED_NOW);
    refund.refund();
    harness.repositories.transactions.seed(refund);

    const output = await useCase.execute({ format: "json" });
    if (output.format !== "json") throw new Error("formato inesperado");
    expect(output.dashboard.monthlyNetRevenue.at(-1)).toEqual({
      month: "2026-05",
      netCents: -6000,
      netFormatted: "-R$ 60,00",
    });
  });

  it("não faz leituras duplicadas do histórico completo ao filtrar por período", async () => {
    const { harness, useCase } = setup();
    const listOrders = vi.spyOn(harness.repositories.orders, "list");
    const listTransactions = vi.spyOn(harness.repositories.transactions, "list");
    const monthlyPaid = vi.spyOn(
      harness.repositories.orders,
      "summarizeMonthlyPaidRevenue",
    );
    const monthlyRefunded = vi.spyOn(
      harness.repositories.transactions,
      "summarizeMonthlyRefundedCents",
    );

    await useCase.execute({
      format: "json",
      from: new Date(FIXED_NOW.getTime() - 60_000).toISOString(),
      to: FIXED_NOW.toISOString(),
    });

    expect(listOrders).not.toHaveBeenCalled();
    expect(listTransactions).not.toHaveBeenCalled();
    expect(monthlyPaid).toHaveBeenCalledTimes(1);
    expect(monthlyRefunded).toHaveBeenCalledTimes(1);
    expect(monthlyPaid.mock.calls[0]![0]).toEqual({
      from: new Date("2025-12-01T00:00:00.000Z"),
      to: FIXED_NOW,
    });
  });

  it("aplica filtros no banco na consulta JSON mesmo com mais de 100 transações", async () => {
    const harness = createHarness();
    const useCase = new GetFinancialDashboardUseCase({
      orders: harness.repositories.orders,
      transactions: harness.repositories.transactions,
      logger: harness.logger,
      now: harness.now,
    });
    harness.repositories.orders.seed(aPaidOrder({ id: "order-pix" }));
    const cardTransactions = Array.from({ length: 100 }, (_, index) => {
      const transaction = aTransaction({
        id: `tx-card-${index}`,
        orderId: "order-pix",
        method: PaymentMethod.CREDIT_CARD,
        externalId: `pay-card-${index}`,
        createdAt: new Date(FIXED_NOW.getTime() + (index + 1) * 60_000),
      });
      transaction.markPaid(FIXED_NOW);
      return transaction;
    });
    const olderPix = aTransaction({
      id: "tx-pix-old",
      orderId: "order-pix",
      method: PaymentMethod.PIX,
      externalId: "pay-pix-old",
      createdAt: new Date(FIXED_NOW.getTime() - 60_000),
    });
    olderPix.markPaid(FIXED_NOW);
    harness.repositories.transactions.seed(...cardTransactions, olderPix);

    const unfiltered = await useCase.execute({ format: "json" });
    if (unfiltered.format !== "json") throw new Error("formato inesperado");
    expect(unfiltered.dashboard.statement).toHaveLength(100);
    expect(unfiltered.dashboard.statementTruncated).toBe(true);
    expect(unfiltered.dashboard.statement.map((entry) => entry.id)).not.toContain(
      "tx-pix-old",
    );

    const filtered = await useCase.execute({
      format: "json",
      method: PaymentMethod.PIX,
    });
    if (filtered.format !== "json") throw new Error("formato inesperado");
    expect(filtered.dashboard.statement).toHaveLength(1);
    expect(filtered.dashboard.statement[0]).toMatchObject({
      id: "tx-pix-old",
      method: PaymentMethod.PIX,
    });
  });

  it("respeita o instante exato de to na evolução mensal", async () => {
    const harness = createHarness();
    const useCase = new GetFinancialDashboardUseCase({
      orders: harness.repositories.orders,
      transactions: harness.repositories.transactions,
      logger: harness.logger,
      now: harness.now,
    });
    const before = anOrder({
      id: "order-before-to",
      createdAt: new Date("2026-04-01T12:00:00.000Z"),
    });
    before.requestPayment(PaymentMethod.PIX);
    before.confirmPayment(new Date("2026-05-10T11:59:59.999Z"));
    const after = anOrder({
      id: "order-after-to",
      createdAt: new Date("2026-04-01T12:00:00.000Z"),
    });
    after.requestPayment(PaymentMethod.PIX);
    after.confirmPayment(new Date("2026-05-10T12:00:01.000Z"));
    harness.repositories.orders.seed(before, after);

    const output = await useCase.execute({
      format: "json",
      to: new Date("2026-05-10T12:00:00.000Z").toISOString(),
    });
    if (output.format !== "json") throw new Error("formato inesperado");
    const may = output.dashboard.monthlyNetRevenue.find(
      (month) => month.month === "2026-05",
    );
    expect(may?.netCents).toBe(5000);
  });

  it("usa limite superior exclusivo no início do mês seguinte", async () => {
    const { harness, useCase } = setup();
    const monthlyPaid = vi.spyOn(
      harness.repositories.orders,
      "summarizeMonthlyPaidRevenue",
    );
    const monthlyRefunded = vi.spyOn(
      harness.repositories.transactions,
      "summarizeMonthlyRefundedCents",
    );

    await useCase.execute({ format: "json" });

    const expectedRange = {
      from: new Date("2025-12-01T00:00:00.000Z"),
      to: new Date("2026-06-01T00:00:00.000Z"),
    };
    expect(monthlyPaid.mock.calls[0]![0]).toEqual(expectedRange);
    expect(monthlyRefunded.mock.calls[0]![0]).toEqual(expectedRange);

    const boundaryHarness = createHarness();
    const mayBoundary = anOrder({ id: "order-may-boundary" });
    mayBoundary.requestPayment(PaymentMethod.PIX);
    mayBoundary.confirmPayment(new Date("2026-05-31T23:59:59.999Z"));
    const juneBoundary = anOrder({ id: "order-june-boundary" });
    juneBoundary.requestPayment(PaymentMethod.PIX);
    juneBoundary.confirmPayment(new Date("2026-06-01T00:00:00.000Z"));
    boundaryHarness.repositories.orders.seed(mayBoundary, juneBoundary);

    const buckets =
      await boundaryHarness.repositories.orders.summarizeMonthlyPaidRevenue(
        expectedRange,
      );
    expect(buckets).toEqual([{ month: "2026-05", cents: 5000 }]);
  });
});

describe("RequestPhotoUploadBatchUseCase", () => {
  it("gera URLs assinadas e registra fotos", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aGallery());
    const useCase = new RequestPhotoUploadBatchUseCase({
      galleries: harness.repositories.galleries,
      unitOfWork: harness.unitOfWork,
      storage: harness.storage,
      logger: harness.logger,
      idFactory: harness.idFactory,
    });

    const output = await useCase.execute({
      galleryId: "gallery-1",
      files: [
        {
          fileName: "IMG_0001.jpg",
          contentType: "image/jpeg",
          sizeBytes: 1024,
          width: 6000,
          height: 4000,
        },
        {
          fileName: "../../evil.png",
          contentType: "image/png",
          sizeBytes: 2048,
          width: 800,
          height: 600,
        },
      ],
    });

    expect(output.uploads).toHaveLength(2);
    expect(harness.repositories.galleries.allPhotos()).toHaveLength(2);
    expect(output.uploads[1]!.fileName).toBe("evil.png");
    expect(output.uploads[0]!.uploadUrl).toContain("r2.test");
  });

  it("rejeita tipo de arquivo não-imagem", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aGallery());
    const useCase = new RequestPhotoUploadBatchUseCase({
      galleries: harness.repositories.galleries,
      unitOfWork: harness.unitOfWork,
      storage: harness.storage,
      logger: harness.logger,
    });

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        files: [
          {
            fileName: "doc.pdf",
            contentType: "application/pdf",
            sizeBytes: 100,
            width: 10,
            height: 10,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(InvalidUploadError);
  });
});

describe("ProcessPhotoDerivativesUseCase", () => {
  it("recusa processar uma galeria inteira acima do limite de lote", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aGallery());
    harness.repositories.galleries.seedPhotos(
      ...Array.from({ length: 51 }, (_, index) => aPhoto({ id: `photo-${index}` })),
    );
    const useCase = new ProcessPhotoDerivativesUseCase({
      unitOfWork: harness.unitOfWork,
      watermark: harness.watermark,
      logger: harness.logger,
    });

    await expect(useCase.execute({ galleryId: "gallery-1" })).rejects.toThrow("até 50 fotos");
    expect(harness.watermark.calls).toHaveLength(0);
  });

  it("gera prévia com marca d'água", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aGallery());
    const photo = aPhoto({ previewKey: undefined });
    harness.repositories.galleries.seedPhotos(photo);
    const useCase = new ProcessPhotoDerivativesUseCase({
      unitOfWork: harness.unitOfWork,
      watermark: harness.watermark,
      logger: harness.logger,
    });

    const output = await useCase.execute({ galleryId: "gallery-1" });

    expect(output.processed).toBe(1);
    expect(output.skipped).toBe(0);
    const outputKey = harness.watermark.calls[0]?.outputKey;
    expect(outputKey).toMatch(/^galleries\/gallery-1\/previews\/photo-1-.+\.jpg$/);
    expect(harness.watermark.calls).toEqual([{ sourceKey: photo.originalKey, outputKey }]);
    expect(harness.repositories.galleries.allPhotos()[0]).toMatchObject({
      originalKey: photo.originalKey, previewKey: outputKey,
    });
  });

  it("queues the generated preview if the photo is deleted during watermarking", async () => {
    const h = createHarness();
    const galleries = h.repositories.galleries;
    galleries.seedGallery(aGallery());
    galleries.seedPhotos(aPhoto({ previewKey: undefined }));
    const useCase = new ProcessPhotoDerivativesUseCase({
      ...h,
      watermark: { async applyWatermark(input) {
        await galleries.deletePhotos("gallery-1", ["photo-1"]);
        return h.watermark.applyWatermark(input);
      } },
    });

    await expect(useCase.execute({ galleryId: "gallery-1" })).resolves.toMatchObject({ processed: 0, skipped: 1 });
    expect(galleries.allPhotos()).toHaveLength(0);
    expect(await galleries.listPendingMediaCleanup("gallery-1")).toContain(h.watermark.calls[0]?.outputKey);
  });

  it("ignora fotos que já têm prévia", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aGallery());
    harness.repositories.galleries.seedPhotos(aPhoto());
    const useCase = new ProcessPhotoDerivativesUseCase({
      unitOfWork: harness.unitOfWork,
      watermark: harness.watermark,
      logger: harness.logger,
    });

    const output = await useCase.execute({ galleryId: "gallery-1" });
    expect(output.skipped).toBe(1);
    expect(output.processed).toBe(0);
  });
});

describe("CreateGalleryUseCase", () => {
  function setup() {
    const harness = createHarness();
    const useCase = new CreateGalleryUseCase({
      galleries: harness.repositories.galleries,
      hasher: harness.hasher,
      logger: harness.logger,
      idFactory: harness.idFactory,
    });
    return { harness, useCase };
  }

  it("cria galeria pública sem PIN", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      title: "Evento público",
      type: GalleryType.PUBLIC_EVENT,
      includedPhotos: 10,
      extraPhotoUnitPriceCents: 3000,
    });

    expect(output.status).toBe(GalleryStatus.DRAFT);
    expect(output.isPrivate).toBe(false);
    const saved = harness.repositories.galleries.allGalleries()[0]!;
    expect(saved.pinHash).toBeNull();
    expect(saved.type).toBe(GalleryType.PUBLIC_EVENT);
  });

  it("persiste o valor do vídeo no álbum público sem cota inclusa", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      title: "Evento público",
      type: GalleryType.PUBLIC_EVENT,
      includedPhotos: 10,
      includedVideos: 5,
      photoPriceCents: 3000,
      videoPriceCents: 1500,
    });

    expect(output.videoPriceCents).toBe(1500);
    expect(output.includedVideos).toBe(0);
    const saved = harness.repositories.galleries.allGalleries()[0]!;
    expect(saved.videoPrice.toCents()).toBe(1500);
    expect(saved.includedVideos).toBe(0);
  });

  it("cria galeria privada com hash de PIN", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      title: "Casamento Ana e João",
      type: GalleryType.PRIVATE,
      includedPhotos: 20,
      extraPhotoUnitPriceCents: 3000,
      pin: "Dom007",
    });

    expect(output.isPrivate).toBe(true);
    expect(JSON.stringify(output)).not.toContain("Dom007");
    const saved = harness.repositories.galleries.allGalleries()[0]!;
    expect(saved.pinHash).toBe("argon2id$Dom007");
  });

  it("rejeita galeria privada sem PIN", async () => {
    const { harness, useCase } = setup();

    await expect(
      useCase.execute({
        title: "Galeria sem PIN",
        type: GalleryType.PRIVATE,
        includedPhotos: 20,
        extraPhotoUnitPriceCents: 3000,
      }),
    ).rejects.toBeInstanceOf(ZodError);
    expect(harness.repositories.galleries.allGalleries()).toHaveLength(0);
  });
});

describe("ListAdminGalleriesUseCase", () => {
  it("lista galerias por data decrescente e conta apenas fotos com prévia", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(
      aGallery({
        id: "gallery-old",
        status: GalleryStatus.DRAFT,
        createdAt: FIXED_NOW,
      }),
      aGallery({
        id: "gallery-new",
        status: GalleryStatus.READY,
        createdAt: new Date("2026-05-02T12:00:00.000Z"),
      }),
    );
    harness.repositories.galleries.seedPhotos(
      aPhoto({ id: "photo-1", galleryId: "gallery-old" }),
      aPhoto({
        id: "photo-2",
        galleryId: "gallery-old",
        previewKey: undefined,
      }),
    );
    const useCase = new ListAdminGalleriesUseCase({
      galleries: harness.repositories.galleries,
      logger: harness.logger,
    });

    const output = await useCase.execute();

    expect(output.items.map((item) => item.id)).toEqual([
      "gallery-new",
      "gallery-old",
    ]);
    expect(output.items[1]).toMatchObject({
      id: "gallery-old",
      status: GalleryStatus.DRAFT,
      photoCount: 1,
      includedPhotos: 2,
      extraPhotoUnitPriceCents: 2500,
    });
  });
});

describe("ListQuoteRequestsUseCase", () => {
  it("lista solicitações por data decrescente", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(
      aQuoteRequest({ id: "quote-old", createdAt: FIXED_NOW }),
      aQuoteRequest({
        id: "quote-new",
        clientName: "Bruno Lima",
        createdAt: new Date("2026-05-02T12:00:00.000Z"),
      }),
    );
    const useCase = new ListQuoteRequestsUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      galleries: harness.repositories.galleries,
    });

    const output = await useCase.execute();

    expect(output.items.map((item) => item.id)).toEqual([
      "quote-new",
      "quote-old",
    ]);
    expect(output.items[0]).toMatchObject({
      clientName: "Bruno Lima",
      email: "ana@example.com",
      createdAt: "2026-05-02T12:00:00.000Z",
    });
  });

  it("lista registro legado com e-mail inválido sem quebrar o CRM", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(
      aQuoteRequest({
        id: "quote-legacy",
        email: Email.reconstitute(".ana@example.com"),
      }),
    );
    const useCase = new ListQuoteRequestsUseCase({
      quoteRequests: harness.repositories.quoteRequests,
      galleries: harness.repositories.galleries,
    });

    const output = await useCase.execute();

    expect(output.items).toHaveLength(1);
    expect(output.items[0]).toMatchObject({
      id: "quote-legacy",
      email: ".ana@example.com",
    });
  });
});

describe("UpdateGalleryStatusUseCase", () => {
  function setup() {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(
      aGallery({ id: "gallery-draft" }),
      aGallery({ id: "gallery-archived", status: GalleryStatus.ARCHIVED }),
    );
    const useCase = new UpdateGalleryStatusUseCase({
      galleries: harness.repositories.galleries,
      logger: harness.logger,
      now: harness.now,
    });
    return { harness, useCase };
  }

  it("publica galeria em rascunho percorrendo DRAFT -> PROCESSING -> READY", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      galleryId: "gallery-draft",
      status: GalleryStatus.READY,
    });

    expect(output.status).toBe(GalleryStatus.READY);
    const saved = await harness.repositories.galleries.findById(
      "gallery-draft",
    );
    expect(saved?.status).toBe(GalleryStatus.READY);
  });

  it("entrega galeria publicada registrando deliveredAt", async () => {
    const { harness, useCase } = setup();
    await useCase.execute({
      galleryId: "gallery-draft",
      status: GalleryStatus.READY,
    });

    const output = await useCase.execute({
      galleryId: "gallery-draft",
      status: GalleryStatus.DELIVERED,
    });

    expect(output.status).toBe(GalleryStatus.DELIVERED);
    expect(output.deliveredAt).toBe(FIXED_NOW.toISOString());
    const saved = await harness.repositories.galleries.findById(
      "gallery-draft",
    );
    expect(saved?.isDelivered).toBe(true);
  });

  it("rejeita transição inválida de galeria arquivada", async () => {
    const { useCase } = setup();

    await expect(
      useCase.execute({
        galleryId: "gallery-archived",
        status: GalleryStatus.READY,
      }),
    ).rejects.toBeInstanceOf(InvalidStateTransitionError);
  });
});

describe("AnonymizeCustomerDataUseCase", () => {
  it("anonimiza solicitação e pedidos do titular (LGPD)", async () => {
    const harness = createHarness();
    harness.repositories.quoteRequests.seed(aQuoteRequest());
    harness.repositories.orders.seed(aPaidOrder());
    const useCase = new AnonymizeCustomerDataUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
      idFactory: harness.idFactory,
    });

    const output = await useCase.execute({ quoteRequestId: "quote-1" });

    expect(output.anonymizedQuoteRequests).toBe(1);
    expect(output.anonymizedOrders).toBe(1);
    const quote = harness.repositories.quoteRequests.all()[0]!;
    expect(quote.clientName).toBe("Cliente anonimizado");
    expect(quote.email.value).toMatch(/@example\.invalid$/);
    expect(quote.message).toBe("");
    expect(harness.repositories.orders.all()[0]!.clientEmail).toBeNull();
  });

  it("anonimiza solicitação por ID com e-mail legado e pedidos relacionados", async () => {
    const harness = createHarness();
    const legacyEmail = Email.reconstitute(".ana@example.com");
    harness.repositories.quoteRequests.seed(
      aQuoteRequest({ id: "quote-legacy", email: legacyEmail }),
    );
    harness.repositories.orders.seed(
      aPaidOrder({ id: "order-legacy", clientEmail: legacyEmail }),
    );
    const useCase = new AnonymizeCustomerDataUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
      idFactory: harness.idFactory,
    });

    const output = await useCase.execute({ quoteRequestId: "quote-legacy" });

    expect(output).toEqual({
      anonymizedQuoteRequests: 1,
      anonymizedOrders: 1,
    });
    const quote = harness.repositories.quoteRequests.all()[0]!;
    expect(quote.clientName).toBe("Cliente anonimizado");
    expect(quote.email.value).toMatch(/@example\.invalid$/);
    expect(quote.email.value).not.toBe(".ana@example.com");
    expect(harness.repositories.orders.all()[0]!.clientEmail).toBeNull();
  });
});
