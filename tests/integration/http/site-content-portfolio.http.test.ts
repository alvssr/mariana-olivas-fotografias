import { setupHttpHarness, adminHeaders, post } from "./http-test-helpers";
import { expect, it } from "vitest";
import { GET as publicCollections } from "@/app/api/portfolio/collections/route";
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

it("sincroniza o CRUD de coleções do Admin com a vitrine e conta só ensaios publicados na API pública", async () => {
  const h = getHarness();
  const publicUrl = "https://studio.test/api/portfolio/collections";
  const adminUrl = "https://studio.test/api/admin/portfolio/collections";
  const headers = await adminHeaders();
  const list = async () => (await publicCollections(new Request(publicUrl))).json();
  expect(await list()).toEqual({ items: [], useCategoryFallback: true });
  expect((await adminCollections(new Request(adminUrl))).status).toBe(401);

  const created = await createCollection(post({ name: "Casamentos", sortOrder: 3 }, headers));
  expect(created.status).toBe(201);
  const { id } = await created.json();
  expect(await list()).toEqual({ items: [], useCategoryFallback: false });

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
  expect(await list()).toMatchObject({ useCategoryFallback: false, items: [{
    id, name: "Casamentos em filme", description: "Coleção editorial", coverImageUrl, sortOrder: 1, itemCount: 1,
  }] });

  expect((await patchCollection({ published: false })).status).toBe(200);
  expect(await list()).toEqual({ items: [], useCategoryFallback: false });
  expect((await deleteCollection(new Request(collectionUrl, { method: "DELETE", headers }))).ok).toBe(true);
  expect(await list()).toEqual({ items: [], useCategoryFallback: true });
});
