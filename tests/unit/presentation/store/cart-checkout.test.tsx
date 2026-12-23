// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cartCheckoutInputSchema, orderDeliveryPath } from "@/application/dtos/cart";
import { CartCheckout } from "@/presentation/components/store/cart-checkout";
import { OrderDelivery } from "@/presentation/components/store/order-delivery";
import { estimateAlbum, type CartAlbum } from "@/application/use-cases/billing/estimate-cart-album";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const groups: CartAlbum[] = [
  {
    albumId: "public", kind: "PUBLIC_ALBUM", title: "Evento público", photoPriceCents: 1000,
    discountMinQuantity: 2, discountPercent: 10,
    items: [
      { photoId: "public-1", mediaType: "PHOTO", fileName: "publica-1.jpg" },
      { photoId: "public-2", mediaType: "PHOTO", fileName: "publica-2.jpg" },
    ],
  },
  {
    albumId: "private", kind: "PRIVATE_EXTRA", title: "Evento privado", pin: "Dom007",
    photoPriceCents: 600, remainingPhotos: 1, remainingVideos: 0, discountMinQuantity: 2, discountPercent: 50,
    items: [
      { photoId: "private-1", mediaType: "PHOTO", fileName: "inclusa.jpg" },
      { photoId: "private-2", mediaType: "PHOTO", fileName: "extra.jpg" },
    ],
  },
];
const receipt = {
  orderId: "cart-order", checkoutUrl: "https://asaas.example/pagar", duplicate: false,
  groups: groups.map((group) => ({
    albumId: group.albumId, title: group.title, kind: group.kind, ...estimateAlbum(group),
    publicPhotos: group.kind === "PUBLIC_ALBUM" ? group.items : [],
  })),
};
const savedOrders = "mo-album-orders";
const trackedOrder = "mo-current-order";
const signedUrl = "https://storage.example/original.jpg?signature=temporary";
const signedDownload = { url: signedUrl, expiresAt: "2026-05-01T12:00:00.000Z", expiresInSeconds: 120 };

function Checkout({ initialGroups = groups, initialOpen = true, emailAvailable = true }: {
  initialGroups?: CartAlbum[]; initialOpen?: boolean; emailAvailable?: boolean;
}) {
  const [cart, setCart] = useState(initialGroups);
  const [open, setOpen] = useState(initialOpen);
  return <><button type="button" onClick={() => setOpen(true)}>Abrir carrinho</button>
    <CartCheckout groups={cart} open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}
    removeAlbum={(albumId) => setCart(cart.filter((group) => group.albumId !== albumId))}
    onPurchase={() => setCart([])} onStatus={() => {}} emailAvailable={emailAvailable} /></>;
}

describe("carrinho de álbuns", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    history.replaceState(null, "", "/galeria");
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function fillInput(name: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("exige nome e e-mail acima do telefone e CPF, mesmo sem envio de e-mail", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => root.render(<Checkout initialGroups={[groups[0]!]} emailAvailable={false} />));
    const form = container.querySelector("form")!;
    expect(Array.from(form.querySelectorAll<HTMLInputElement>("input:not([type=radio])"), (input) =>
      input.labels?.[0]?.textContent)).toEqual(["Nome completo", "E-mail", "Telefone com DDD", "CPF ou CNPJ do pagador"]);
    expect(form.querySelector<HTMLInputElement>('[name="cartName"]')?.required).toBe(true);
    expect(form.querySelector<HTMLInputElement>('[name="cartEmail"]')?.required).toBe(true);
    expect(Array.from(form.querySelectorAll("dt"), (label) => label.textContent)).toEqual(["Subtotal", "Desconto", "Total"]);

    await fillInput("cartName", "  ");
    await fillInput("cartEmail", "inválido");
    await fillInput("payerPhone", "11912345678");
    await fillInput("payerDocument", "12345678901");
    await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Confira o nome completo, e-mail");
  });

  it("exibe o desconto por álbum, gera uma cobrança e atualiza automaticamente", async () => {
    let status = "PENDING";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const createObjectURL = vi.fn(() => "blob:temporary");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
    const fetchMock = vi.fn<(path: string, init: RequestInit) => Promise<Response>>(async (path) => {
      if (path === "/api/store/cart") return Response.json(receipt);
      if (path === "/api/store/cart/status") return Response.json({ ...receipt, status, canResend: true });
      if (path === "/api/store/cart/resend") return Response.json({ ...receipt, status, canResend: true });
      if (path === "/api/galleries/download") return Response.json(signedDownload);
      if (path === signedUrl) return new Response("original de teste");
      throw new Error(path);
    });
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => root.render(<Checkout />));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(container.textContent).toContain("Mariana Olivas Fotografias");
    expect(container.textContent).toMatch(/Desconto− R\$\s*2,00/);
    expect(container.textContent).toMatch(/TotalR\$\s*24,00/);
    expect(container.textContent).toContain("extra.jpg");
    await fillInput("cartName", "  Ana Olivas  ");
    await fillInput("payerPhone", "11912345678");
    await fillInput("payerDocument", "12345678901");
    await fillInput("cartEmail", "cliente@example.com");
    await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    const [path, init] = fetchMock.mock.calls[0]!;
    expect(path).toBe("/api/store/cart");
    const request = cartCheckoutInputSchema.parse(JSON.parse(String(init.body)));
    expect(request).toMatchObject({
      clientName: "Ana Olivas",
      clientEmail: "cliente@example.com",
      groups: [
        { kind: "PUBLIC_ALBUM", albumId: "public", expectedPrice: { totalCents: 1800 } },
        { kind: "PRIVATE_EXTRA", albumId: "private", expectedPrice: { totalCents: 600 } },
      ],
    });
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(1);
    expect(sessionStorage.getItem(trackedOrder)).toBe(request.downloadToken);
    expect(container.textContent).toContain("Aguardando confirmação automática");
    expect(container.textContent).not.toContain("Baixar original");
    status = "PAID";
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(container.textContent).toContain("Pagamento confirmado");
    expect(container.textContent).toContain("publica-1.jpg");
    expect(container.textContent).toContain("Baixar todos os disponíveis");
    expect(click).toHaveBeenCalledTimes(2);
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(signedUrl, expect.objectContaining({ cache: "no-store", credentials: "omit" }));
    expect(container.innerHTML).not.toContain(signedUrl);
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
    const calls = fetchMock.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
    const manual = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Baixar original")!;
    await act(async () => manual.click());
    const save = container.querySelector<HTMLAnchorElement>("a[download]")!;
    expect(save.download).toBe("publica-1.jpg");
    expect(save.href).toBe("blob:temporary");
    save.click();
    expect(click).toHaveBeenCalledTimes(3);
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);

    const resend = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Reenviar link por e-mail",
    )!;
    await act(async () => resend.click());
    expect(fetchMock).toHaveBeenLastCalledWith("/api/store/cart/resend", expect.objectContaining({
      body: JSON.stringify({ downloadToken: request.downloadToken }),
    }));
    expect(container.textContent).toContain("Link reenviado");
  });

  it("recupera pelo link de e-mail sem persistir o comprovante e limpa o armazenamento legado", async () => {
    const token = "a".repeat(64);
    localStorage.setItem(savedOrders, JSON.stringify([token]));
    localStorage.setItem("mo-gallery-downloaded:private", JSON.stringify(["private-2"]));
    sessionStorage.setItem("album-download:public:public-1", token);
    history.replaceState(null, "", `/galeria#pedido=${token}`);
    const fetchMock = vi.fn(async () => Response.json({ ...receipt, groups: [], status: "PAID", canResend: true }));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => root.render(<Checkout initialGroups={[]} initialOpen={false} />));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(location.hash).toBe("");
    expect(container.textContent).toContain("Pagamento confirmado");
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/store/cart/status", expect.objectContaining({
      body: JSON.stringify({ downloadToken: token, includePayment: true }),
    }));
  });

  it("lê os comprovantes legados antes de limpar e consulta só o pedido escolhido", async () => {
    const orders = ["a".repeat(64), "b".repeat(64)];
    localStorage.setItem(savedOrders, JSON.stringify(orders));
    const fetchMock = vi.fn(async () => Response.json({ ...receipt, groups: [], status: "PAID", canResend: true }));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => root.render(<Checkout initialOpen={false} />));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(localStorage.getItem(savedOrders)).not.toBeNull();
    await act(async () => container.querySelector("button")!.click());
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(localStorage.getItem(savedOrders)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain("extra.jpg");
    const select = container.querySelector("select")!;
    expect(select.options).toHaveLength(3);
    await act(async () => {
      select.value = "1";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/store/cart/status", expect.objectContaining({
      body: JSON.stringify({ downloadToken: orders[1], includePayment: true }),
    }));
    expect(container.textContent).toContain("Pagamento confirmado");
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it("permite retomar apenas o checkout em andamento na mesma aba", async () => {
    const token = "a".repeat(64);
    sessionStorage.setItem(trackedOrder, token);
    const fetchMock = vi.fn(async () => Response.json({ ...receipt, status: "PENDING", canResend: true }));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => root.render(<Checkout key="restaurado" initialGroups={[]} />));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    const resume = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Acompanhar pedido recente")!;
    await act(async () => resume.click());
    expect(container.textContent).toContain("Aguardando confirmação automática");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/store/cart/status", expect.objectContaining({
      body: JSON.stringify({ downloadToken: token, includePayment: true }),
    }));
  });

  it("abre a página de entrega pelo fragmento e mantém o link e o original fora do armazenamento", async () => {
    const token = "b".repeat(64);
    history.replaceState(null, "", orderDeliveryPath(token));
    vi.stubGlobal("URL", Object.assign(class extends URL {}, {
      createObjectURL: vi.fn(() => "blob:delivery"),
      revokeObjectURL: vi.fn(),
    }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const fetchMock = vi.fn<(path: string, init: RequestInit) => Promise<Response>>(async (path) => {
      if (path === "/api/store/cart/status") return Response.json({
        ...receipt,
        groups: [receipt.groups[0]],
        status: "PAID",
        deliveryOnly: true,
        canResend: false,
      });
      if (path === "/api/galleries/download") return Response.json(signedDownload);
      if (path === signedUrl) return new Response("original de teste");
      throw new Error(path);
    });
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => root.render(<OrderDelivery />));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(location.hash).toBe("");
    expect(fetchMock).toHaveBeenCalledWith("/api/store/cart/status", expect.objectContaining({
      body: JSON.stringify({ downloadToken: token }), cache: "no-store",
    }));
    expect(click).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("publica-1.jpg");
    expect(container.innerHTML).not.toContain(signedUrl);
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });
});
