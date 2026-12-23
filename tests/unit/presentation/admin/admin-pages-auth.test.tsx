import type { ReactElement, ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminDashboardPage from "@/app/admin/page";
import AdminSiteContentPage from "@/app/admin/conteudo/page";
import AdminCrmPage from "@/app/admin/crm/page";
import AdminTestimonialsPage from "@/app/admin/depoimentos/page";
import AdminGalleriesPage from "@/app/admin/galerias/page";
import AdminPortfolioPage from "@/app/admin/portfolio/page";
import AdminProfilePage from "@/app/admin/perfil/page";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { createHarness } from "../../../support/in-memory/harness";
import { InMemoryAdminSessionRepository } from "../../../support/in-memory/repositories";

const state = vi.hoisted(() => ({
  cookieToken: undefined as string | undefined,
  container: null as unknown,
  redirect: vi.fn(),
  headers: vi.fn(() => {
    throw new Error("headers() não deve ser chamado");
  }),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "mo_admin_session" && state.cookieToken
        ? { value: state.cookieToken }
        : undefined,
  }),
  headers: state.headers,
}));
vi.mock("next/navigation", () => ({ redirect: state.redirect }));
vi.mock("@/infrastructure/composition/container", () => ({
  getContainer: () => state.container,
}));
vi.mock("@/presentation/components/admin/shell/admin-shell", () => ({
  AdminShell: ({ title, children }: { title: string; children?: ReactNode }) => (
    <section data-admin-shell={title}>{children}</section>
  ),
}));
vi.mock("@/presentation/components/admin/auth/admin-logout-button", () => ({
  AdminLogoutButton: () => <button type="button">Sair</button>,
}));
vi.mock("@/presentation/components/admin/financial/financial-dashboard", () => ({
  FinancialDashboardView: ({
    dashboard,
  }: {
    dashboard: { grossRevenueCents: number };
  }) => <div data-dashboard-gross={dashboard.grossRevenueCents} />,
}));
vi.mock("@/presentation/components/admin/content/site-content-manager", () => ({
  SiteContentManager: () => <div data-manager="site-content" />,
}));
vi.mock("@/presentation/components/admin/crm/crm-kanban", () => ({
  CrmKanban: () => <div data-manager="crm" />,
}));
vi.mock("@/presentation/components/admin/content/testimonial-manager", () => ({
  TestimonialManager: () => <div data-manager="testimonials" />,
}));
vi.mock("@/presentation/components/admin/gallery/gallery-manager", () => ({
  GalleryManager: () => <div data-manager="galleries" />,
}));
vi.mock("@/presentation/components/admin/content/portfolio-manager", () => ({
  PortfolioManager: () => <div data-manager="portfolio" />,
}));
vi.mock("@/presentation/components/admin/auth/admin-profile-form", () => ({
  AdminProfileForm: () => <div data-manager="profile" />,
}));
vi.mock("@/presentation/components/ui/button", () => ({
  ButtonLink: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const TEST_SECRET = "test-admin-secret-0123456789";
let adminAuth: JwtAdminAuthorization;

const PAGES: Array<{
  name: string;
  render: () => ReactElement;
  marker: string;
}> = [
  {
    name: "dashboard",
    render: () => <AdminDashboardPage />,
    marker: "data-dashboard-gross",
  },
  {
    name: "conteúdo",
    render: () => <AdminSiteContentPage />,
    marker: "data-manager=\"site-content\"",
  },
  {
    name: "CRM",
    render: () => <AdminCrmPage />,
    marker: "data-manager=\"crm\"",
  },
  {
    name: "depoimentos",
    render: () => <AdminTestimonialsPage />,
    marker: "data-manager=\"testimonials\"",
  },
  {
    name: "galerias",
    render: () => <AdminGalleriesPage />,
    marker: "data-manager=\"galleries\"",
  },
  {
    name: "portfólio",
    render: () => <AdminPortfolioPage />,
    marker: "data-manager=\"portfolio\"",
  },
  {
    name: "perfil",
    render: () => <AdminProfilePage />,
    marker: "data-manager=\"profile\"",
  },
];

async function adminToken(role = "admin"): Promise<string> {
  if (role !== "admin") {
    return new SignJWT({ role })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("admin@studio.test")
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode(TEST_SECRET));
  }
  return (await adminAuth.issueSession("admin@studio.test", 300)).token;
}

async function renderPage(element: ReactElement): Promise<string> {
  const stream = await renderToReadableStream(element);
  await stream.allReady;
  return await new Response(stream).text();
}

const fetchSpy = vi.fn(() => {
  throw new Error("fetch interno não deve ser chamado");
});

beforeEach(() => {
  const harness = createHarness();
  adminAuth = new JwtAdminAuthorization(
    TEST_SECRET,
    new InMemoryAdminSessionRepository(),
    { now: harness.now },
  );
  state.cookieToken = undefined;
  state.container = {
    ...harness,
    ...harness.repositories,
    adminAuth,
  };
  state.redirect.mockReset();
  state.headers.mockClear();
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("autenticação das páginas administrativas", () => {
  it.each(PAGES)(
    "redireciona ao login em $name sem JWT administrativo válido",
    async ({ render }) => {
      state.cookieToken = await adminToken("user");

      await renderPage(render());

      expect(state.redirect).toHaveBeenCalledExactlyOnceWith("/admin/login");
    },
  );

  it.each(PAGES)(
    "renderiza $name somente com JWT administrativo válido",
    async ({ render, marker }) => {
      state.cookieToken = await adminToken();

      const html = await renderPage(render());

      expect(html).toContain(marker);
      expect(state.redirect).not.toHaveBeenCalled();
    },
  );

  it("carrega o dashboard direto pelo caso de uso, sem fetch por Host/X-Forwarded-Proto", async () => {
    state.cookieToken = await adminToken();

    const html = await renderPage(<AdminDashboardPage />);

    expect(html).toContain("data-dashboard-gross=\"0\"");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(state.headers).not.toHaveBeenCalled();
    expect(state.redirect).not.toHaveBeenCalled();
  });
});
