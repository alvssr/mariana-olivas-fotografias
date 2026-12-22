import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { revalidatePath } from "next/cache";
import { beforeEach, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { POST as requestContentUpload } from "@/app/api/admin/content/uploads/route";
import { GET as publicMedia } from "@/app/api/media/[...key]/route";
import { ADMIN_SESSION_COOKIE } from "@/presentation/http/admin-session";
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
import { aSiteContent, createHarness, InMemoryAdminSessionRepository } from "../support/in-memory";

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
let adminAuth: JwtAdminAuthorization;

beforeEach(() => {
  h = createHarness();
  adminAuth = new JwtAdminAuthorization(secret, new InMemoryAdminSessionRepository(), {
    now: h.now,
  });
  vi.mocked(getContainer).mockReturnValue({
    ...h,
    ...h.repositories,
    adminAuth,
    webhookMapper: new AsaasWebhookPayloadMapper(),
    webhookVerifier: new AsaasWebhookVerifier(secret),
  });
});

async function adminToken() {
  return (await adminAuth.issueSession("studio", 300)).token;
}

function patch(body: unknown, headers?: Record<string, string>) {
  return new Request("https://studio.test/api/admin/site-content", {
    method: "PATCH",
    body: JSON.stringify(body),
    headers,
  });
}

function uploadRequest(scope: "hero" | "about", count: number, headers?: HeadersInit) {
  const file = { fileName: `new-${scope}.jpg`, contentType: "image/jpeg", sizeBytes: 5 };
  return new Request("https://studio.test/api/admin/content/uploads", {
    method: "POST",
    headers,
    body: JSON.stringify({ scope, files: Array.from({ length: count }, () => file) }),
  });
}

it.each(["hero", "about"] as const)("exige sessão admin e aceita uma imagem em %s", async (scope) => {
  expect((await requestContentUpload(uploadRequest(scope, 1))).status).toBe(401);

  const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${await adminToken()}` };
  const multiple = await requestContentUpload(uploadRequest(scope, 2, headers));
  expect(multiple.status).toBe(400);
  expect(h.storage.uploads).toHaveLength(0);

  const response = await requestContentUpload(uploadRequest(scope, 1, headers));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { uploads } = await response.json();
  expect(uploads).toHaveLength(1);
  const [ticket] = uploads;
  expect(ticket.key).toMatch(new RegExp(`^site/uploads/.+-new-${scope}\\.jpg$`));
  expect(ticket.publicUrl).toBe(`/api/media/${ticket.key}`);
  expect(ticket.uploadUrl).toBe(`https://r2.test/${ticket.key}?sig=test&ttl=600`);
  expect(h.storage.uploads).toEqual([{
    key: ticket.key, contentType: "image/jpeg", expiresInSeconds: 600,
  }]);

  const mediaRequest = () => new Request(`https://studio.test${ticket.publicUrl}`);
  const mediaParams = { params: Promise.resolve({ key: ticket.key.split("/") }) };
  expect((await publicMedia(mediaRequest(), mediaParams)).status).toBe(404);

  const media = await publicMedia(
    new Request(`https://studio.test${ticket.publicUrl}`, { headers }),
    mediaParams,
  );
  expect(media.status).toBe(307);
  expect(media.headers.get("location")).toBe(`https://r2.test/${ticket.key}?sig=test&ttl=300`);
});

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

it("publica Hero, Sobre e Rodapé em um PATCH e recarrega Admin, API pública e Home", async () => {
  h.repositories.siteContent.seed(aSiteContent());
  const headers = { authorization: `Bearer ${await adminToken()}` };
  const request = (path: string) => new Request(`https://studio.test${path}`, { headers });
  const initial = await (await adminSiteContent(request("/api/admin/site-content"))).json();
  const heroImageUrl = "/api/media/site/uploads/new-hero.jpg";
  const aboutImageUrl = "/api/media/site/uploads/new-about.jpg";

  vi.mocked(revalidatePath).mockClear();
  const updated = await updateSiteContent(patch({
    heroImageUrl,
    heroTitle: "Hero publicado",
    heroImageFraming: { focusX: 20, focusY: 65, zoom: 1.2, fitMode: "cover" },
    aboutImageFraming: { focusX: 85, focusY: 5, zoom: 2.5, fitMode: "contain" },
    aboutImageUrl,
    aboutDescription: "Sobre publicado",
    studioName: "Estúdio Luz",
    studioLocation: "Cuiabá, MT",
    studioEmail: "oi@estudioluz.com.br",
    studioWhatsApp: "+55 (11) 91234-5678",
    instagramHandle: "@estudio.luz",
  }, headers));
  expect(updated.status).toBe(200);
  const expected = {
    ...initial,
    hero: {
      ...initial.hero, imageUrl: heroImageUrl, title: "Hero publicado",
      framing: { focusX: 20, focusY: 65, zoom: 1.2, fitMode: "cover" },
    },
    about: {
      ...initial.about, imageUrl: aboutImageUrl, description: "Sobre publicado",
      framing: { focusX: 85, focusY: 5, zoom: 2.5, fitMode: "contain" },
    },
    studio: {
      name: "Estúdio Luz",
      location: "Cuiabá, MT",
      email: "oi@estudioluz.com.br",
      whatsapp: "5511912345678",
      instagramHandle: "estudio.luz",
    },
  };
  expect(await updated.json()).toEqual(expected);
  expect(revalidatePath).toHaveBeenCalledTimes(2);
  expect(revalidatePath).toHaveBeenCalledWith("/");
  expect(revalidatePath).toHaveBeenCalledWith("/galeria-privada");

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
  expect(html).toContain("Hero publicado");
  expect(html).toContain("[--page-container-width:1640px]");
  const heroGrid = html.match(/<div class="([^"]*items-stretch[^"]*lg:grid-cols-12[^"]*)"/)?.[1].split(" ");
  expect(heroGrid).toEqual(expect.arrayContaining([
    "grid", "grid-cols-1", "max-w-[var(--page-container-width)]", "lg:grid-cols-12", "items-stretch", "lg:min-h-[calc(80svh-5rem)]",
  ]));
  const imageStyle = (url: string) => html.match(/<img\b[^>]+>/g)
    ?.find((tag) => tag.includes(`src="${url}"`))
    ?.match(/style="([^"]+)"/)?.[1].split(";");
  expect(imageStyle(heroImageUrl)).toEqual(expect.arrayContaining([
    "object-fit:cover", "object-position:20% 65%", "transform-origin:20% 65%", "transform:scale(1.2)",
  ]));
  expect(imageStyle(aboutImageUrl)).toEqual(expect.arrayContaining([
    "object-fit:contain", "object-position:85% 5%", "transform-origin:85% 5%", "transform:scale(2.5)",
  ]));
  const process = html.match(/<section id="como-funciona"[\s\S]*?<\/section>/)?.[0];
  expect(process).toContain("Como funciona");
  expect(process).toContain("scroll-mt-24");
  expect(process).not.toMatch(/<hr\b|\bborder-b\b/);
  expect(html).toContain("Sobre publicado");
  expect(html).toContain("Estúdio Luz");
  expect(html).toContain("Cuiabá, MT");
  expect(html).toContain('href="mailto:oi@estudioluz.com.br"');
  expect(html).toContain('href="https://instagram.com/estudio.luz"');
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
