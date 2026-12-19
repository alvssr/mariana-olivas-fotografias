import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";

export interface HomeCategory {
  name: string;
  filter: string;
  description: string;
  count: string;
  image: string;
  alt: string;
}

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

export const TESTIMONIAL_IMAGE = {
  src: "https://images.unsplash.com/photo-1529636798458-92182e662485?auto=format&fit=crop&w=1200&q=80",
  alt: "Casal sorrindo após a cerimônia ao ar livre",
};

export const HOME_CATEGORIES: HomeCategory[] = [
  {
    name: "Casamentos Intimistas",
    filter: "Casamento",
    description: "Cerimônias no campo, na cidade e elopements",
    count: "32 ensaios",
    image:
      "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80",
    alt: "Cerimônia de casamento intimista ao ar livre",
  },
  {
    name: "Gestantes",
    filter: "Gestante",
    description: "Luz natural em casa ou ao ar livre",
    count: "24 ensaios",
    image:
      "https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=1200&q=80",
    alt: "Retrato de gestante próximo a janela iluminada",
  },
  {
    name: "Família",
    filter: "Família",
    description: "Documentação espontânea do cotidiano",
    count: "19 ensaios",
    image:
      "https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=1200&q=80",
    alt: "Família caminhando em parque arborizado ao entardecer",
  },
  {
    name: "Retratos Autorais",
    filter: "Retrato",
    description: "Estúdio minimalista e marca pessoal",
    count: "27 ensaios",
    image:
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=1200&q=80",
    alt: "Retrato editorial feminino em luz de janela",
  },
];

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
