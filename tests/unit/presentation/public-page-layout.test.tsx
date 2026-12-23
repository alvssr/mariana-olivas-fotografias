import { renderToReadableStream } from "react-dom/server";
import { expect, it, vi } from "vitest";
import GaleriaIndexPage from "@/app/galeria/page";
import PortfolioPage from "@/app/portfolio/page";
import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/presentation/http/load-public-site-content", () => ({
  loadPublicSiteContent: async () => DEFAULT_SITE_CONTENT,
}));

it.each([
  ["Portfólio", <PortfolioPage key="portfolio" />, 3],
  ["Álbuns de eventos", <GaleriaIndexPage key="galeria" searchParams={Promise.resolve({})} />, 2],
] as const)("alinha o cabeçalho, conteúdo e rodapé de %s com a homepage", async (title, page, containers) => {
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  const html = await new Response(stream).text();

  expect(html).toContain("[--page-container-width:1640px]");
  expect(html).toContain(`>${title}</h1>`);
  expect(html.match(/class="[^"]*max-w-\[var\(--page-container-width\)\][^"]*px-5[^"]*md:px-8[^"]*lg:px-12[^"]*"/g))
    .toHaveLength(containers);
  expect(html).toMatch(/<header[^>]*><div[^>]*max-w-\[var\(--page-container-width,1320px\)\]/);
  expect(html).toMatch(/<footer[^>]*><div[^>]*max-w-\[var\(--page-container-width,1320px\)\]/);
});
