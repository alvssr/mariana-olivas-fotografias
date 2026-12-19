/**
 * Valores padrão da vitrine usados como fallback enquanto o conteúdo
 * editorial não foi personalizado no painel administrativo (ou quando
 * um campo é deixado em branco).
 */
export const DEFAULT_SITE_CONTENT = {
  hero: {
    imageUrl:
      "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1600&q=80",
    imageAlt:
      "Casal caminhando de mãos dadas em jardim sob luz dourada de fim de tarde",
    kicker: "São Paulo · Atendimento em todo o Brasil",
    title:
      "Fotografia autoral para histórias que merecem permanecer em silêncio e luz.",
    description:
      "Casamentos intimistas, gestações, famílias e retratos conduzidos com calma, direção gentil e estética editorial atemporal.",
    primaryCtaLabel: "Solicitar orçamento",
    secondaryCtaLabel: "Explorar portfólio",
  },
  about: {
    imageUrl:
      "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=1200&q=80",
    imageAlt: "Retrato editorial em luz natural de janela",
    description:
      "O estúdio nasceu da vontade de fotografar sem pressa. Cada encontro é conduzido com escuta, direção gentil e respeito ao ritmo de quem está diante da câmera.\n\nTrabalhamos com luz natural e uma paleta editorial atemporal, criando imagens que permanecem — no álbum, na parede e na memória.",
  },
  studio: {
    name: "Mariana Olivas Fotografias",
    location: "Estúdio em Pinheiros, São Paulo",
    email: "contato@marianaolivas.com.br",
    instagramHandle: "marianaolivasfoto",
  },
} as const;
