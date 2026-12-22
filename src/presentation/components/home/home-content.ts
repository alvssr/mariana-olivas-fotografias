import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";

export const HERO_IMAGE = {
  src: DEFAULT_SITE_CONTENT.hero.imageUrl,
  alt: DEFAULT_SITE_CONTENT.hero.imageAlt,
};

export const STUDIO_IMAGE = {
  src: DEFAULT_SITE_CONTENT.about.imageUrl,
  alt: DEFAULT_SITE_CONTENT.about.imageAlt,
};

/**
 * O otimizador do Next só aceita hosts configurados em `remotePatterns`.
 * URLs customizadas escolhidas no admin são exibidas sem otimização para
 * não quebrar a vitrine (evita dependência de configuração de host).
 */
export function shouldBypassImageOptimization(src: string): boolean {
  // Editorial media redirects to a signed storage URL outside remotePatterns.
  if (src.startsWith("/api/media/")) return true;
  try {
    const hostname = new URL(src).hostname;
    return (
      hostname !== "images.unsplash.com" &&
      hostname !== "lh3.googleusercontent.com"
    );
  } catch {
    return true;
  }
}

export const STUDIO_STATS = [
  { value: "10", label: "anos de estúdio" },
  { value: "400+", label: "histórias registradas" },
  { value: "12", label: "datas por mês" },
];

export const PROCESS_STEPS = [
  {
    step: "Etapa 1 · Conversa e curadoria",
    title: "Escuta e proposta sob medida",
    description:
      "Você preenche o orçamento em poucos minutos. Em até 24 horas enviamos uma proposta exclusiva com roteiro sugerido, valores e contrato digital.",
  },
  {
    step: "Etapa 2 · O dia do ensaio",
    title: "Direção gentil e luz natural",
    description:
      "Sem poses rígidas. Conduzimos o encontro respeitando o ritmo de vocês, buscando a melhor janela de luz natural do local escolhido.",
  },
  {
    step: "Etapa 3 · Entrega editorial",
    title: "Galeria privada e impressões",
    description:
      "Em até 15 dias úteis você recebe a galeria online em alta resolução com curadoria de cor individual e opção de álbum artesanal em linho.",
  },
];
