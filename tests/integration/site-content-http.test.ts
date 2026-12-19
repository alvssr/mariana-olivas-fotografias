import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { revalidatePath } from "next/cache";
import { beforeEach, expect, it, vi } from "vitest";
import Home from "@/app/page";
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

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/presentation/components/ui/header", () => ({ Header: () => null }));
vi.mock("@/presentation/components/portfolio/portfolio-collections-showcase", () => ({
  PortfolioCollectionsShowcase: () => null,
}));
vi.mock("@/presentation/components/portfolio/portfolio-preview", () => ({
  PortfolioPreview: () => null,
}));
vi.mock("@/presentation/components/testimonials/testimonials-showcase", () => ({
  TestimonialsShowcase: () => null,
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
    studio: DEFAULT_SITE_CONTENT.studio,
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

it("devolve as fotos trocadas no PATCH e recarrega Admin, API pública e Home", async () => {
  h.repositories.siteContent.seed(aSiteContent());
  const headers = { authorization: `Bearer ${await adminToken()}` };
  const request = (path: string) => new Request(`https://studio.test${path}`, { headers });
  const initial = await (await adminSiteContent(request("/api/admin/site-content"))).json();
  const heroImageUrl = "/api/media/site/uploads/new-hero.jpg";
  const aboutImageUrl = "/api/media/site/uploads/new-about.jpg";

  vi.mocked(revalidatePath).mockClear();
  const hero = await updateSiteContent(patch({ heroImageUrl }, headers));
  expect(hero.status).toBe(200);
  expect(await hero.json()).toEqual({
    ...initial,
    hero: { ...initial.hero, imageUrl: heroImageUrl },
  });
  const about = await updateSiteContent(patch({ aboutImageUrl }, headers));
  expect(about.status).toBe(200);
  const expected = {
    ...initial,
    hero: { ...initial.hero, imageUrl: heroImageUrl },
    about: { ...initial.about, imageUrl: aboutImageUrl },
  };
  expect(await about.json()).toEqual(expected);
  expect(revalidatePath).toHaveBeenCalledTimes(2);
  expect(revalidatePath).toHaveBeenCalledWith("/");

  const adminReload = await adminSiteContent(request("/api/admin/site-content"));
  const publicReload = await publicSiteContent(request("/api/site-content"));
  for (const response of [adminReload, publicReload]) {
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(expected);
  }

  const stream = await renderToReadableStream(createElement(Home));
  await stream.allReady;
  const html = await new Response(stream).text();
  expect(html).toContain(`src="${heroImageUrl}"`);
  expect(html).toContain(`src="${aboutImageUrl}"`);
  expect(html).not.toContain(initial.hero.imageUrl);
  expect(html).not.toContain(initial.about.imageUrl);
});

it("atualiza somente os dados do estúdio e renderiza os contatos no rodapé", async () => {
  h.repositories.siteContent.seed(aSiteContent({
    heroTitle: "Hero personalizado",
    aboutDescription: "Sobre personalizado",
  }));
  const renderHome = async () => {
    const stream = await renderToReadableStream(createElement(Home));
    await stream.allReady;
    return new Response(stream).text();
  };
  const defaultHtml = await renderHome();
  expect(defaultHtml).toContain('href="https://instagram.com/marianaolivasfoto"');
  expect(defaultHtml).toContain("Estúdio em Pinheiros, São Paulo");

  const headers = { authorization: `Bearer ${await adminToken()}` };
  const updated = await updateSiteContent(patch({
    studioName: "Estúdio Luz",
    studioLocation: "Cuiabá, MT",
    studioEmail: "  oi@estudioluz.com.br  ",
    instagramHandle: "  @estudio.luz  ",
  }, headers));
  expect(updated.status).toBe(200);
  const body = await updated.json();
  expect(body).toMatchObject({
    hero: { title: "Hero personalizado" },
    about: { description: "Sobre personalizado" },
    studio: {
      name: "Estúdio Luz",
      location: "Cuiabá, MT",
      email: "oi@estudioluz.com.br",
      instagramHandle: "estudio.luz",
    },
  });
  const publicView = await publicSiteContent(new Request("https://studio.test/api/site-content"));
  expect(await publicView.json()).toEqual(body);

  const footer = (await renderHome()).match(/<footer[\s\S]*?<\/footer>/)?.[0];
  expect(footer).toContain("Estúdio Luz");
  expect(footer).toContain("Cuiabá, MT");
  expect(footer).toContain('href="mailto:oi@estudioluz.com.br"');
  expect(footer).toContain('href="https://instagram.com/estudio.luz"');
  expect(footer).toContain(">@estudio.luz</a>");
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
