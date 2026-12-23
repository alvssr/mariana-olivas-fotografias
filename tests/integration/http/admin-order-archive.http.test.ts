import { adminHeaders, setupHttpHarness } from "./http-test-helpers";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/orders/archive/route";
import { aDeliveredGallery, aPaidOrder, aPhoto, aTransaction } from "../../support/in-memory";

const getHarness = setupHttpHarness();
const url = "https://studio.test/api/admin/orders/archive?orderId=order-1&transactionId=transaction-1";

async function seedOrder(count: number) {
  const h = getHarness();
  const photos = Array.from({ length: count }, (_, index) => aPhoto({
    id: `photo-${index}`, fileName: index === 0 ? "../festa.jpg" : "festa.jpg",
    originalKey: `galleries/gallery-1/originals/${index}.jpg`,
  }));
  const order = aPaidOrder({ photoIds: photos.map((photo) => photo.id) });
  const transaction = aTransaction();
  transaction.markPaid(h.now());
  h.repositories.orders.seed(order);
  h.repositories.transactions.seed(transaction, aTransaction({ id: "tx-other", orderId: "other-order", externalId: "pay_other" }));
  await h.repositories.galleries.save(aDeliveredGallery());
  h.repositories.galleries.seedPhotos(...photos, aPhoto({ id: "unrelated-photo" }));
  return { h, order, photos };
}

afterEach(() => vi.unstubAllGlobals());

it("streams only sold originals as an attachment, with safe unique entry names and an exact length", async () => {
  const { h, photos } = await seedOrder(2);
  const stat = vi.spyOn(h.storage, "getObjectSize").mockResolvedValue(3);
  const fetchFile = vi.fn()
    .mockResolvedValueOnce(new Response("one", { headers: { "Content-Length": "3" } }))
    .mockResolvedValueOnce(new Response("two", { headers: { "Content-Length": "3" } }));
  vi.stubGlobal("fetch", fetchFile);
  const headers = await adminHeaders();

  expect((await GET(new Request(`${url}&check=1`, { headers }))).status).toBe(204);
  expect(fetchFile).not.toHaveBeenCalled();
  const response = await GET(new Request(url, { headers }));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toBe('attachment; filename="fotos-do-pedido.zip"');
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const archive = Buffer.from(await response.arrayBuffer());
  expect(archive.length).toBe(Number(response.headers.get("content-length")));
  expect(archive.readUInt32LE(0)).toBe(0x04034b50);
  expect(archive.subarray(30, 30 + archive.readUInt16LE(26)).toString()).toBe("001-festa.jpg");
  expect(archive.includes("002-festa.jpg")).toBe(true);
  expect(archive.includes("one")).toBe(true);
  expect(archive.includes("two")).toBe(true);
  expect(archive.readUInt32LE(archive.length - 22)).toBe(0x06054b50);
  expect(h.storage.downloads.map(({ key }) => key)).toEqual(photos.map(({ originalKey }) => originalKey));
  expect(stat.mock.calls.map(([key]) => key)).toEqual([...photos, ...photos].map(({ originalKey }) => originalKey));
});

it("rechecks admin, order and payment before reading storage metadata", async () => {
  const { h, order } = await seedOrder(2);
  const stat = vi.spyOn(h.storage, "getObjectSize");
  const headers = await adminHeaders();
  expect((await GET(new Request(url))).status).toBe(401);
  expect((await GET(new Request(url.replace("transaction-1", "tx-other"), { headers }))).status).toBe(404);
  order.markDisputed(h.now());
  await h.repositories.orders.save(order);
  expect((await GET(new Request(url, { headers }))).status).toBe(409);
  expect(stat).not.toHaveBeenCalled();
});

it.each([500, 501])("applies the archive photo count limit at %i files", async (count) => {
  const { h } = await seedOrder(count);
  const stat = vi.spyOn(h.storage, "getObjectSize").mockResolvedValue(1);
  const fetchFile = vi.fn(async () => new Response("x", { headers: { "Content-Length": "1" } }));
  vi.stubGlobal("fetch", fetchFile);
  const response = await GET(new Request(url, { headers: await adminHeaders() }));
  if (count === 501) {
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("miniaturas") });
    expect(stat).not.toHaveBeenCalled();
    expect(fetchFile).not.toHaveBeenCalled();
  } else {
    expect(response.status).toBe(200);
    const archive = Buffer.from(await response.arrayBuffer());
    expect(archive.length).toBe(Number(response.headers.get("content-length")));
    expect(archive.readUInt16LE(archive.length - 12)).toBe(500);
    expect(stat).toHaveBeenCalledTimes(500);
    expect(fetchFile).toHaveBeenCalledTimes(500);
  }
});

it("returns fallback guidance for oversize ZIPs before signing originals", async () => {
  const { h } = await seedOrder(2);
  vi.spyOn(h.storage, "getObjectSize").mockResolvedValue(101 * 1024 * 1024);
  const response = await GET(new Request(url, { headers: await adminHeaders() }));
  expect(response.status).toBe(413);
  expect(await response.json()).toMatchObject({ message: expect.stringContaining("miniaturas") });
  expect(h.storage.downloads).toHaveLength(0);
});

it("fails the stream instead of silently delivering an incomplete ZIP", async () => {
  const { h } = await seedOrder(2);
  vi.spyOn(h.storage, "getObjectSize").mockResolvedValue(3);
  const fetchFile = vi.fn().mockResolvedValue(new Response("x", { headers: { "Content-Length": "3" } }));
  vi.stubGlobal("fetch", fetchFile);
  const response = await GET(new Request(url, { headers: await adminHeaders() }));
  await expect(response.arrayBuffer()).rejects.toThrow("Não foi possível preparar o ZIP");
  expect(fetchFile).toHaveBeenCalledOnce();
});

it("cancels the storage fetch when the browser stops reading", async () => {
  const { h } = await seedOrder(2);
  vi.spyOn(h.storage, "getObjectSize").mockResolvedValue(3);
  const upstream = Promise.withResolvers<AbortSignal>();
  const fetchFile = vi.fn(async (_url: string, { signal }: RequestInit) => {
    upstream.resolve(signal!);
    return new Response(new ReadableStream(), { headers: { "Content-Length": "3" } });
  });
  vi.stubGlobal("fetch", fetchFile);
  const response = await GET(new Request(url, { headers: await adminHeaders() }));
  const reader = response.body!.getReader();
  await reader.read();
  await reader.cancel();
  expect((await upstream.promise).aborted).toBe(true);
  expect(fetchFile).toHaveBeenCalledOnce();
});
