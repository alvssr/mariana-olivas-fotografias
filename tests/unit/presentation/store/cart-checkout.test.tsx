// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cartCheckoutInputSchema } from "@/application/dtos/cart";
import { CartCheckout } from "@/presentation/components/store/cart-checkout";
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

function Checkout({ initialGroups = groups, initialOpen = true }: {
  initialGroups?: CartAlbum[]; initialOpen?: boolean;
}) {
  const [cart, setCart] = useState(initialGroups);
  const [open, setOpen] = useState(initialOpen);
  return <CartCheckout groups={cart} open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}
    removeAlbum={(albumId) => setCart(cart.filter((group) => group.albumId !== albumId))}
    onPurchase={() => setCart([])} onStatus={() => {}} emailAvailable />;
}

describe("carrinho de álbuns", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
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

  it("exibe o desconto por álbum, gera uma cobrança e atualiza automaticamente", async () => {
    let status = "PENDING";
    const fetchMock = vi.fn<(path: string, init: RequestInit) => Promise<Response>>(async (path) => {
      if (path === "/api/store/cart") return Response.json(receipt);
      if (path === "/api/store/cart/status") return Response.json({ ...receipt, status, canResend: true });
      if (path === "/api/store/cart/resend") return Response.json({ ...receipt, status, canResend: true });
      throw new Error(path);
    });
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => root.render(<Checkout />));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(container.textContent).toContain("Mariana Olivas Fotografias");
    expect(container.textContent).toMatch(/Desconto− R\$\s*2,00/);
    expect(container.textContent).toMatch(/TotalR\$\s*24,00/);
    expect(container.textContent).toContain("extra.jpg");
    await fillInput("payerPhone", "11912345678");
    await fillInput("payerDocument", "12345678901");
    await fillInput("cartEmail", "cliente@example.com");
    await act(async () => container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    const [path, init] = fetchMock.mock.calls[0]!;
    expect(path).toBe("/api/store/cart");
    const request = cartCheckoutInputSchema.parse(JSON.parse(String(init.body)));
    expect(request).toMatchObject({
      groups: [
        { kind: "PUBLIC_ALBUM", albumId: "public", expectedPrice: { totalCents: 1800 } },
        { kind: "PRIVATE_EXTRA", albumId: "private", expectedPrice: { totalCents: 600 } },
      ],
    });
    expect(JSON.parse(localStorage.getItem(savedOrders)!)).toEqual([request.downloadToken]);
    expect(container.textContent).toContain("Aguardando confirmação automática");
    expect(container.textContent).not.toContain("Solicitar original");
    status = "PAID";
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(container.textContent).toContain("Pagamento confirmado");
    expect(container.textContent).toContain("Solicitar original");
    const calls = fetchMock.mock.calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(fetchMock).toHaveBeenCalledTimes(calls);

    const resend = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Reenviar link por e-mail",
    )!;
    await act(async () => resend.click());
    expect(fetchMock).toHaveBeenLastCalledWith("/api/store/cart/resend", expect.objectContaining({
      body: JSON.stringify({ downloadToken: request.downloadToken }),
    }));
    expect(container.textContent).toContain("Link reenviado");
  });

  it("recupera pelo link de e-mail e permite abrir o mesmo pedido salvo após recarregar", async () => {
    const token = "a".repeat(64);
    history.replaceState(null, "", `/galeria#pedido=${token}`);
    const fetchMock = vi.fn(async () => Response.json({ ...receipt, status: "PAID", canResend: true }));
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => root.render(<Checkout initialGroups={[]} initialOpen={false} />));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(location.hash).toBe("");
    expect(container.textContent).toContain("Pagamento confirmado");
    expect(localStorage.getItem(savedOrders)).toBe(JSON.stringify([token]));

    await act(async () => root.render(<Checkout key="restaurado" initialGroups={[]} />));
    await act(async () => vi.advanceTimersByTimeAsync(0));
    const select = container.querySelector("select")!;
    await act(async () => {
      select.value = token;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("Pagamento confirmado");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/store/cart/status", expect.objectContaining({
      body: JSON.stringify({ downloadToken: token }),
    }));
  });
});
