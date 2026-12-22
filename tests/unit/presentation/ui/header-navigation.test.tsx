// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeaderNavigation } from "@/presentation/components/ui/header-navigation";

const state = { pathname: "/" };
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("navegação principal", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    state.pathname = "/";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<HeaderNavigation studioName="Mariana Olivas" />));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("omite o acesso privado nos menus desktop e mobile", async () => {
    const links = Array.from(container.querySelectorAll("a")).map((link) => ({
      href: link.getAttribute("href"),
      label: link.textContent,
    }));
    expect(links).toEqual(expect.arrayContaining([
      { href: "/portfolio", label: "Portfólio" },
      { href: "/#agenda", label: "Agenda" },
      { href: "/galeria", label: "Galeria" },
      { href: "/orcamento", label: "Solicitar orçamento" },
    ]));
    expect(container.querySelector('a[href="/galeria-privada"]')).toBeNull();
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Abrir menu"]')!.click());
    const mobile = container.querySelector('nav[aria-label="Navegação mobile"]')!;
    expect(mobile.querySelector('a[href="/galeria"]')).not.toBeNull();
    expect(mobile.querySelector('a[href="/galeria-privada"]')).toBeNull();
  });

  it("marca a Galeria pública como ativa", async () => {
    state.pathname = "/galeria";
    await act(async () => root.render(<HeaderNavigation studioName="Mariana Olivas" />));
    const active = Array.from(container.querySelectorAll('a[aria-current="page"]')).map(
      (link) => link.textContent,
    );
    expect(active).toEqual(["Galeria"]);
  });
});
