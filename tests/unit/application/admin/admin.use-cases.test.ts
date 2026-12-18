import { describe, expect, it } from "vitest";
import { OrderItem } from "@/domain/entities/order-item";
import { OrderType } from "@/domain/enums/order-type";
import { Money } from "@/domain/value-objects/money";
import { InvalidUploadError } from "@/application/errors/application-error";
import { GetFinancialDashboardUseCase } from "@/application/use-cases/admin/get-financial-dashboard.use-case";
import { RequestPhotoUploadBatchUseCase } from "@/application/use-cases/admin/request-photo-upload-batch.use-case";
import { ProcessPhotoDerivativesUseCase } from "@/application/use-cases/admin/process-photo-derivatives.use-case";
import { AnonymizeCustomerDataUseCase } from "@/application/use-cases/admin/anonymize-customer-data.use-case";
import {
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
    });
    return { harness, useCase };
  }

  it("calcula KPIs brutos, líquidos, saldo e ticket médio", async () => {
    const { useCase } = setup();

    const output = await useCase.execute({ format: "json" });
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
  });

  it("exporta extrato CSV", async () => {
    const { useCase } = setup();

    const output = await useCase.execute({ format: "csv" });
    if (output.format !== "csv") throw new Error("formato inesperado");

    expect(output.csv.split("\n")[0]).toBe(
      "data,pedido,tipo,status,metodo,valor_centavos,transacao_externa",
    );
    expect(output.csv).toContain("pay_refund");
  });
});

describe("RequestPhotoUploadBatchUseCase", () => {
  it("gera URLs assinadas e registra fotos", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aGallery());
    const useCase = new RequestPhotoUploadBatchUseCase({
      galleries: harness.repositories.galleries,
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
      galleries: harness.repositories.galleries,
      watermark: harness.watermark,
      logger: harness.logger,
    });

    await expect(useCase.execute({ galleryId: "gallery-1" })).rejects.toThrow("até 50 fotos");
    expect(harness.watermark.calls).toHaveLength(0);
  });

  it("gera prévia com marca d'água", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aGallery());
    harness.repositories.galleries.seedPhotos(
      aPhoto({ previewKey: undefined }),
    );
    const useCase = new ProcessPhotoDerivativesUseCase({
      galleries: harness.repositories.galleries,
      watermark: harness.watermark,
      logger: harness.logger,
    });

    const output = await useCase.execute({ galleryId: "gallery-1" });

    expect(output.processed).toBe(1);
    expect(output.skipped).toBe(0);
    expect(harness.watermark.calls).toHaveLength(1);
    expect(harness.repositories.galleries.allPhotos()[0]!.previewKey).toBe(
      "galleries/gallery-1/previews/photo-1.jpg",
    );
  });

  it("ignora fotos que já têm prévia", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aGallery());
    harness.repositories.galleries.seedPhotos(aPhoto());
    const useCase = new ProcessPhotoDerivativesUseCase({
      galleries: harness.repositories.galleries,
      watermark: harness.watermark,
      logger: harness.logger,
    });

    const output = await useCase.execute({ galleryId: "gallery-1" });
    expect(output.skipped).toBe(1);
    expect(output.processed).toBe(0);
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
});
