import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { beforeEach, expect, it, vi } from "vitest";
import { GET as publicSiteContent } from "@/app/api/site-content/route";
import {
  GET as adminSiteContent,
  PATCH as updateSiteContent,
} from "@/app/api/admin/site-content/route";
import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";
import { getContainer } from "@/infrastructure/composition/container";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import {
  AsaasWebhookPayloadMapper,
  AsaasWebhookVerifier,
} from "@/infrastructure/payments/asaas-webhook";
import { aSiteContent, createHarness } from "../support/in-memory";

vi.mock("@/infrastructure/composition/container", () => ({
  getContainer: vi.fn(),
}));
vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

const secret = randomUUID();
let h: ReturnType<typeof createHarness>;

beforeEach(() => {
  h = createHarness();
  vi.mocked(getContainer).mockReturnValue({
    ...h,
    ...h.repositories,
    adminAuth: new JwtAdminAuthorization(secret),
    webhookMapper: new AsaasWebhookPayloadMapper(),
    webhookVerifier: new AsaasWebhookVerifier(secret),
  });
});

async function adminToken() {
  return new SignJWT({ role: "admin" })
    .setSubject("studio")
    .setExpirationTime("5m")
    .setProtectedHeader({ alg: "HS256" })
    .sign(new TextEncoder().encode(secret));
}

function patch(body: unknown, headers?: Record<string, string>) {
  return new Request("https://studio.test/api/admin/site-content", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers,
  });
}

it("expõe o conteúdo público com fallback e depois reflete o que foi editado", async () => {
  const initial = await publicSiteContent(
    new Request("https://studio.test/api/site-content"),
  );
  expect(initial.status).toBe(200);
  expect(await initial.json()).toEqual({
    hero: {
      imageUrl: DEFAULT_SITE_CONTENT.hero.imageUrl,
      imageAlt: DEFAULT_SITE_CONTENT.hero.imageAlt,
      kicker: DEFAULT_SITE_CONTENT.hero.kicker,
      title: DEFAULT_SITE_CONTENT.hero.title,
      description: DEFAULT_SITE_CONTENT.hero.description,
      primaryCtaLabel: DEFAULT_SITE_CONTENT.hero.primaryCtaLabel,
      secondaryCtaLabel: DEFAULT_SITE_CONTENT.hero.secondaryCtaLabel,
    },
    about: {
      imageUrl: DEFAULT_SITE_CONTENT.about.imageUrl,
      imageAlt: DEFAULT_SITE_CONTENT.about.imageAlt,
      description: DEFAULT_SITE_CONTENT.about.description,
    },
    updatedAt: null,
  });

  h.repositories.siteContent.seed(
    aSiteContent({
      heroTitle: "Hero persistido",
      aboutDescription: "Sobre persistido",
    }),
  );
  const stored = await publicSiteContent(
    new Request("https://studio.test/api/site-content"),
  );
  expect(await stored.json()).toMatchObject({
    hero: { title: "Hero persistido" },
    about: { description: "Sobre persistido" },
    updatedAt: h.now().toISOString(),
  });
});

it("protege leitura e escrita administrativas e persiste com PATCH", async () => {
  expect(
    (
      await adminSiteContent(
        new Request("https://studio.test/api/admin/site-content"),
      )
    ).status,
  ).toBe(401);
  expect((await updateSiteContent(patch({ heroTitle: "Sem auth" }))).status).toBe(
    401,
  );

  const headers = { authorization: `Bearer ${await adminToken()}` };
  const loaded = await adminSiteContent(
    new Request("https://studio.test/api/admin/site-content", { headers }),
  );
  expect(loaded.status).toBe(200);
  expect(await loaded.json()).toMatchObject({
    hero: { title: DEFAULT_SITE_CONTENT.hero.title },
    about: { description: DEFAULT_SITE_CONTENT.about.description },
  });

  const updated = await updateSiteContent(
    patch(
      {
        heroImageUrl: "/api/media/site/uploads/hero.jpg",
        heroTitle: "  Título público novo  ",
        heroKicker: "Rio de Janeiro · Brasil",
        heroDescription: "Nova descrição curta.",
        heroPrimaryCtaLabel: "Agendar ensaio",
        heroSecondaryCtaLabel: "Conhecer portfólio",
        aboutImageUrl: "/api/media/site/uploads/sobre.jpg",
        aboutDescription: "Novo texto do Sobre.",
      },
      headers,
    ),
  );
  expect(updated.status).toBe(200);
  const body = await updated.json();
  expect(body).toMatchObject({
    hero: {
      imageUrl: "/api/media/site/uploads/hero.jpg",
      title: "Título público novo",
      kicker: "Rio de Janeiro · Brasil",
      description: "Nova descrição curta.",
      primaryCtaLabel: "Agendar ensaio",
      secondaryCtaLabel: "Conhecer portfólio",
    },
    about: {
      imageUrl: "/api/media/site/uploads/sobre.jpg",
      description: "Novo texto do Sobre.",
    },
    updatedAt: h.now().toISOString(),
  });

  const publicView = await publicSiteContent(
    new Request("https://studio.test/api/site-content"),
  );
  expect(await publicView.json()).toEqual(body);
  expect(await h.repositories.siteContent.get()).toMatchObject({
    heroTitle: "Título público novo",
    aboutDescription: "Novo texto do Sobre.",
  });
});

it("retorna 400 para payload vazio ou imagem inválida", async () => {
  const headers = { authorization: `Bearer ${await adminToken()}` };
  const empty = await updateSiteContent(patch({}, headers));
  expect(empty.status).toBe(400);
  expect(await empty.json()).toMatchObject({ error: "VALIDATION_ERROR" });

  const invalid = await updateSiteContent(
    patch({ heroImageUrl: "ftp://cdn.test/hero.jpg" }, headers),
  );
  expect(invalid.status).toBe(400);
  expect(await h.repositories.siteContent.get()).toBeNull();
});
