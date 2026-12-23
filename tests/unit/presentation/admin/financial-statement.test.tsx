// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FinancialDashboard, StatementEntry } from "@/application/dtos/admin";
import type { AdminOrderDetails } from "@/application/use-cases/admin/admin-order-details.use-case";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { FinancialDashboardView } from "@/presentation/components/admin/financial/financial-dashboard";
import { FinancialStatement } from "@/presentation/components/admin/financial/financial-statement";
import { saveOriginal } from "@/presentation/components/gallery/save-original";

vi.mock("@/presentation/components/gallery/save-original", () => ({ saveOriginal: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
  useRouter: () => ({ refresh: vi.fn() }),
}));

const entry: StatementEntry = {
  id: "tx-1",
  orderId: "order-1",
  createdAt: "2026-12-06T10:00:00.000Z",
  origin: OrderType.ALBUM,
  method: PaymentMethod.PIX,
  status: TransactionStatus.REFUNDED,
  disputed: true,
  canOverrideStatus: false,
  amountCents: 5000,
  amountFormatted: "R$ 50,00",
};

const details: AdminOrderDetails = {
  orderId: entry.orderId,
  transactionId: entry.id,
  createdAt: entry.createdAt,
  origin: OrderType.ALBUM,
  method: PaymentMethod.PIX,
  orderStatus: OrderStatus.REFUNDED,
  transactionStatus: TransactionStatus.REFUNDED,
  grossCents: 6000,
  discountCents: 1000,
  netCents: 5000,
  buyerEmail: "ana@example.com",
  buyerPhone: null,
  items: [{ id: "item-1", description: "Fotos da formatura", quantity: 2, subtotalCents: 5000 }],
  media: [{ id: "photo-1", fileName: "formatura.jpg", mediaType: GalleryMediaType.PHOTO, previewUrl: "https://storage.test/preview" }],
  gatewayReference: "pay_123",
  paidAt: entry.createdAt,
  cancelledAt: null,
  refunded: true,
  refundedAt: entry.createdAt,
  disputedAt: entry.createdAt,
  statusOverride: {
    status: OrderStatus.PAID,
    manualOverride: true,
    reason: "Comprovante conferido",
    updatedBy: "studio",
    updatedAt: entry.createdAt,
    transactionId: entry.id,
  },
  canOverrideStatus: false,
  canResendDelivery: false, canShareDelivery: false,
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const fetchMock = vi.fn(async (url: string) => Response.json(url.startsWith("/api/admin/orders/details?")
  ? details
  : { statement: [entry], statementLimit: 100, statementTruncated: false },
));

beforeEach(async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(<FinancialStatement statement={[entry]} />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("abre pelo botão focável do pedido e exibe itens, status e auditoria sob demanda", async () => {
  const row = container.querySelector("tbody tr")!;
  expect(row.querySelector(".text-finance-album")?.textContent).toBe("Álbuns e produtos");
  expect(row.querySelector(".text-finance-refunded")?.textContent).toBe("Reembolsado");
  const dispute = row.querySelector(".text-finance-critical");
  expect(dispute?.textContent).toBe("Em disputa");
  expect(dispute?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  const trigger = container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
  expect(trigger.tabIndex).toBe(0);
  expect(trigger.getAttribute("aria-label")).toBe("Ver detalhes do pedido order-1");
  expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/orders/details"), expect.anything());

  await act(async () => trigger.click());

  const dialog = container.querySelector("dialog")!;
  expect(dialog.open).toBe(true);
  const previewsHeading = dialog.querySelector("h4")!;
  expect(previewsHeading.textContent).toBe("Pré-visualização das imagens (1 foto)");
  expect(previewsHeading.parentElement?.previousElementSibling?.textContent).toContain("2 × Fotos da formatura");
  expect(dialog.textContent).toContain("formatura.jpg");
  expect(dialog.querySelector<HTMLButtonElement>('[aria-label="Baixar formatura.jpg"]')?.disabled).toBe(true);
  expect(dialog.textContent).not.toContain("Baixar tudo (.zip)");
  expect(dialog.textContent).toContain("Reembolsado");
  expect(dialog.textContent).toContain("Comprovante conferido");
  expect(dialog.textContent).toContain("Estorno:");
  expect(dialog.textContent).toContain("Disputa registrada");
  expect(dialog.querySelector(".text-finance-critical")?.textContent).toBe("Em disputa");
  expect(dialog.textContent).not.toContain("Reenviar e-mail de entrega");
  expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders/details?orderId=order-1&transactionId=tx-1", expect.anything());
});

it("checks the ZIP, preserves individual downloads, and hands the archive to the browser", async () => {
  const pending = Promise.withResolvers<Response>();
  fetchMock.mockResolvedValueOnce(Response.json({ ...details, canShareDelivery: true }))
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click());
  const dialog = container.querySelector("dialog")!;
  const button = [...dialog.querySelectorAll("button")].find((item) => item.textContent === "Baixar tudo (.zip)")!;
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.getAttribute("href")).toBe("/api/admin/orders/archive?orderId=order-1&transactionId=tx-1");
    expect(this.hasAttribute("download")).toBe(true);
  });
  try {
    await act(async () => button.click());
    expect(button.disabled).toBe(true);
    expect(dialog.textContent).toContain("Verificando o tamanho do ZIP…");
    expect(dialog.querySelector<HTMLButtonElement>('[aria-label="Baixar formatura.jpg"]')?.disabled).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders/archive?orderId=order-1&transactionId=tx-1&check=1", expect.anything());

    await act(async () => pending.resolve(Response.json({ message: "O ZIP excede 200 MiB. Baixe as fotos pelas miniaturas." }, { status: 413 })));
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain("Baixe as fotos pelas miniaturas.");
    expect(click).not.toHaveBeenCalled();

    await act(async () => button.click());
    expect(click).toHaveBeenCalledOnce();
    expect(dialog.textContent).toContain("Acompanhe o progresso nos downloads do navegador");
  } finally {
    click.mockRestore();
  }
});

it("downloads the selected photo and isolates loading and errors to its thumbnail", async () => {
  const secondPhoto = { ...details.media[0]!, id: "photo-2", fileName: "retrato.jpg", previewUrl: null };
  const pending = Promise.withResolvers<Response>();
  const original = {
    url: "https://storage.test/signed-original", fileName: "retrato.jpg",
    expiresAt: "2026-12-06T10:02:00.000Z", expiresInSeconds: 120,
  };
  fetchMock.mockResolvedValueOnce(Response.json({ ...details, canShareDelivery: true, media: [...details.media, secondPhoto] }))
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(Response.json(original));
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click());

  const dialog = container.querySelector("dialog")!;
  const first = dialog.querySelector<HTMLButtonElement>('[aria-label="Baixar formatura.jpg"]')!;
  const second = dialog.querySelector<HTMLButtonElement>('[aria-label="Baixar retrato.jpg"]')!;
  expect(dialog.textContent).toContain("Pré-visualização das imagens (2 fotos)");
  expect(first.textContent).toBe("formatura.jpg");
  expect(first.title).toBe("Clique para baixar");
  expect(first.querySelector("img")?.src).toBe(details.media[0]!.previewUrl);
  expect(second.textContent).toContain("Sem prévia");
  await act(async () => first.click());
  expect(first.closest("li")?.querySelector('[role="status"]')?.textContent).toBe("Baixando…");
  expect(first.disabled).toBe(true);
  expect(second.disabled).toBe(false);
  await act(async () => second.click());
  expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders/details?orderId=order-1&transactionId=tx-1&photoId=photo-2", expect.anything());
  expect(saveOriginal).toHaveBeenCalledWith(original.url, original.fileName, expect.anything());
  await act(async () => pending.resolve(new Response(null, { status: 409 })));
  expect(first.closest("li")?.querySelector('[role="alert"]')?.textContent).toBe("Falha ao baixar. Tente novamente.");
  expect(first.disabled).toBe(false);
  expect(second.closest("li")?.querySelector('[role="alert"]')).toBeNull();
});

it.each(["Esc", "fundo", "botão"])("fecha pelo %s e devolve o foco ao pedido", async (method) => {
  await act(async () => container.querySelector<HTMLTableCellElement>("tbody td")!.click());
  const dialog = container.querySelector("dialog")!;
  await act(async () => {
    if (method === "Esc") dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    else if (method === "fundo") dialog.click();
    else dialog.querySelector<HTMLButtonElement>("header button")!.click();
  });
  expect(container.querySelector("dialog")).toBeNull();
  expect(document.activeElement).toBe(container.querySelector('button[aria-haspopup="dialog"]'));
});

it("mantém o total bruto e informa que sinais já estão contabilizados em Pacotes", async () => {
  const dashboard: FinancialDashboard = {
    period: { from: null, to: null },
    grossRevenueCents: 10000,
    grossRevenueFormatted: "R$ 100,00",
    refundedCents: 0,
    refundedFormatted: "R$ 0,00",
    netRevenueCents: 10000,
    netRevenueFormatted: "R$ 100,00",
    availableBalanceCents: 10000,
    availableBalanceFormatted: "R$ 100,00",
    asaasRevenue: {
      grossFormatted: "R$ 100,00", feesFormatted: "R$ 3,00", netFormatted: "R$ 97,00",
      reportedPayments: 1, missingPayments: 2,
    },
    receivableCents: 0,
    receivableFormatted: "R$ 0,00",
    averageTicketCents: 10000,
    averageTicketFormatted: "R$ 100,00",
    paidOrders: 1,
    revenueByOrigin: [{ origin: OrderType.PACKAGE, orders: 1, grossCents: 10000 }],
    monthlyNetRevenue: [],
    statementLimit: 100,
    statementTruncated: false,
    statement: [entry],
  };
  await act(async () => root.render(<FinancialDashboardView dashboard={dashboard} />));

  expect(container.querySelector('svg[aria-label*="Total bruto"] text')?.textContent).toBe("R$ 100,00");
  const legend = container.querySelector('ul[aria-label="Participação por origem"]');
  expect(Array.from(legend?.querySelectorAll("li") ?? [], (item) => item.textContent)).toEqual([
    "Pacotes100%",
    "Fotos Extras0%",
    "Álbuns Públicos0%",
    "SinaisIncluídos em Pacotes",
  ]);
  expect(container.querySelectorAll('section[aria-label="Indicadores financeiros"] svg[aria-hidden="true"]')).toHaveLength(4);
  const asaas = container.querySelector('section[aria-label="Receita após tarifas do Asaas"]');
  expect(asaas?.textContent).toContain("R$ 97,00");
  expect(asaas?.textContent).toContain("Tarifas R$ 3,00");
  expect(asaas?.textContent).toContain("2 pagamento(s) sem valor líquido");
});

it.each(["11987654321", null])("oferece entrega via WhatsApp somente com número do comprador (%s)", async (buyerPhone) => {
  const path = `/entrega#pedido=${"a".repeat(64)}`;
  fetchMock.mockResolvedValueOnce(Response.json({ ...details, buyerPhone, canShareDelivery: true }))
    .mockResolvedValueOnce(Response.json({ path }));
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click());
  const dialog = container.querySelector("dialog")!;
  const findButton = (label: string) => [...dialog.querySelectorAll("button")].find(({ textContent }) => textContent?.includes(label));
  await act(async () => findButton("Gerar link de entrega")!.click());
  expect(findButton("Copiar link de entrega")).toBeDefined();

  const whatsapp = [...dialog.querySelectorAll<HTMLAnchorElement>('a[href^="https://wa.me/"]')]
    .find(({ textContent }) => textContent?.includes("Enviar pelo WhatsApp"));
  if (buyerPhone) {
    expect(dialog.textContent).toContain("(11) 98765-4321");
    expect(whatsapp && new URL(whatsapp.href).pathname).toBe("/5511987654321");
    expect(whatsapp && new URL(whatsapp.href).searchParams.get("text")).toContain(new URL(path, location.origin).href);
  } else expect(whatsapp).toBeUndefined();
});

it("permite contatar o comprador de um pedido pendente sem liberar a entrega", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({
    ...details, buyerPhone: "11987654321", orderStatus: OrderStatus.AWAITING_PAYMENT,
    transactionStatus: TransactionStatus.PENDING, canShareDelivery: false,
  }));
  await act(async () => container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!.click());
  const dialog = container.querySelector("dialog")!;
  expect(dialog.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')?.href).toMatch(/^https:\/\/wa\.me\/5511987654321/);
  expect(dialog.textContent).not.toContain("Gerar link de entrega");
});
