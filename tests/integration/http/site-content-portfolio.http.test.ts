import { setupHttpHarness, adminHeaders, post } from "./http-test-helpers";
import { expect, it } from "vitest";
import { GET as publicCollections } from "@/app/api/portfolio/collections/route";
import { POST as createItem } from "@/app/api/admin/portfolio/route";
import { PATCH as updateItem } from "@/app/api/admin/portfolio/[id]/route";
import { PORTFOLIO_ITEM_JSON_MAX_BYTES } from "@/application/dtos/content";
import { MAX_PORTFOLIO_IMAGES } from "@/domain/entities/portfolio-item";
import {
  GET as adminCollections,
  POST as createCollection,
} from "@/app/api/admin/portfolio/collections/route";
import {
  PATCH as updateCollection,
  DELETE as deleteCollection,
} from "@/app/api/admin/portfolio/collections/[id]/route";
import { aPortfolioItem } from "../../support/in-memory";

const getHarness = setupHttpHarness();

it("accepts a full-size portfolio and keeps both mutation bodies bounded", async () => {
  const headers = await adminHeaders();
  const images = Array.from({ length: MAX_PORTFOLIO_IMAGES }, (_, index) =>
    `https://example.com/${index}/${"界".repeat(2000)}`,
  );
  const created = await createItem(post({ title: "Casamento", category: "Eventos", images }, headers));
  expect(created.status).toBe(201);
  const { id } = await created.json();
  const patch = (body: unknown) => updateItem(new Request(`https://studio.test/api/admin/portfolio/${id}`, {
    method: "PATCH", headers, body: JSON.stringify(body),
  }));
  expect((await patch({ images })).status).toBe(200);
  const oversized = { images, padding: "a".repeat(PORTFOLIO_ITEM_JSON_MAX_BYTES) };
  expect((await createItem(post(oversized, headers))).status).toBe(413);
  expect((await patch(oversized)).status).toBe(413);
  expect((await createCollection(post({ name: "Coleção", padding: "a".repeat(64 * 1024) }, headers))).status).toBe(413);
});

it("sincroniza o CRUD de coleções do Admin com a vitrine e conta só ensaios publicados na API pública", async () => {
  const h = getHarness();
  const publicUrl = "https://studio.test/api/portfolio/collections";
  const adminUrl = "https://studio.test/api/admin/portfolio/collections";
  const headers = await adminHeaders();
  const list = async () => (await publicCollections(new Request(publicUrl))).json();
  expect(await list()).toEqual({ items: [] });
  expect((await adminCollections(new Request(adminUrl))).status).toBe(401);

  const created = await createCollection(post({ name: "Casamentos", sortOrder: 3 }, headers));
  expect(created.status).toBe(201);
  const { id } = await created.json();
  expect(await list()).toEqual({ items: [] });

  h.repositories.portfolio.seed(
    aPortfolioItem({ id: "publicado", collectionId: id, published: true }),
    aPortfolioItem({ id: "rascunho", collectionId: id, published: false }),
  );
  const coverImageUrl = "/api/media/portfolio/capa.jpg";
  const collectionUrl = adminUrl + "/" + id;
  const patchCollection = (body: unknown) => updateCollection(new Request(collectionUrl, {
    method: "PATCH", headers, body: JSON.stringify(body),
  }));
  expect((await patchCollection({
    name: "Casamentos em filme", description: "Coleção editorial", coverImageUrl, sortOrder: 1, published: true,
  })).status).toBe(200);
  const admin = await adminCollections(new Request(adminUrl, { headers }));
  expect(await admin.json()).toMatchObject({ items: [{ id, name: "Casamentos em filme", sortOrder: 1, published: true }] });
  expect(await list()).toMatchObject({ items: [{
    id, name: "Casamentos em filme", description: "Coleção editorial", coverImageUrl, sortOrder: 1, itemCount: 1,
  }] });

  expect((await patchCollection({ published: false })).status).toBe(200);
  expect(await list()).toEqual({ items: [] });
  expect((await deleteCollection(new Request(collectionUrl, { method: "DELETE", headers }))).ok).toBe(true);
  expect(await list()).toEqual({ items: [] });
});
