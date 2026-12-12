# Design System — Mariana Olivas Fotografias (Stitch)

> Fonte canônica: `design/stitch/mariana_olivas_fotografias_design_system.md`.
> Este documento mapeia os tokens aprovados e as 10 telas exportadas do Google Stitch.
> Regra inviolável (AGENTS.md §2): nenhuma tela deve ser substituída por template genérico.

## 1. Tokens de Cor

| Token | Hex | Uso |
| --- | --- | --- |
| `--color-primary` | `#1B3B2B` | CTAs, etapa ativa, links de destaque (Verde Floresta Profundo) |
| `--color-primary-hover` | `#12291E` | Estado hover do primário (Verde Musgo Escuro) |
| `--color-secondary` | `#9EA7AD` | Metadados, ícones secundários, divisores (Prata Acetinado) |
| `--color-border` | `#D8DEE2` | Bordas estruturais `1px` de cards e inputs (Prata Névoa) |
| `--color-soft-highlight` | `#E8EFEA` | Pacotes selecionados, chips ativos, confirmações (Verde Sálvia Suave) |
| `--color-background` | `#F8F9F8` | Fundo mineral da página (Off-White Mineral) |
| `--color-surface` | `#FFFFFF` | Superfícies de cards/painéis (Branco Puro) |
| `--color-text-primary` | `#181C1A` | Texto principal (Grafite Profundo) |
| `--color-text-muted` | `#5C6661` | Texto secundário (Cinza Ardósia) |

Tokens adicionais de apoio (do Stitch): `surface-subtle` `#F1F4F2`, `error` `#BA1A1A`, `on-primary` `#FFFFFF`.

## 2. Tipografia

- **Serifada editorial:** `Cormorant Garamond` → títulos/display (pesos 400/500/600).
- **Sans funcional:** `Plus Jakarta Sans` → UI, corpo, formulários, tabelas.
- Valores monetários e etapas usam `tabular-nums`.
- Escala display/headline tem variantes `-mobile` (ex.: `56px` → `32px`).

## 3. Espaçamento, Formas e Movimento

- Grid fluido, largura máxima de conteúdo `1320px`; desktop 12 col, tablet 8 col, mobile 1 col.
- Espaçamento base múltiplo de `4px`/`8px`; `section-lg` = `80px`; `page-margin` = `24px`.
- Raios: fotos `2px–4px`; botões/inputs/cards `6px–12px`; `full` para pills.
- Profundidade por contraste tonal + bordas `1px` (sem sombras pesadas / sem backdrop-blur).
- Estado selecionado: fundo `#E8EFEA` + borda `1px solid #1B3B2B`.
- Movimento discreto (`180ms` estado, `320ms` imagem), respeitando `prefers-reduced-motion`.

## 4. As 10 Telas (subpastas em `design/stitch/`)

| # | Pasta | Contexto | Objetivo principal |
| --- | --- | --- | --- |
| 1 | `home_editorial` | Público | Vitrine editorial de abertura com hero e navegação para portfólio/orçamento. |
| 2 | `galeria_de_portfolio_por_categoria` | Público | Grade masonry por categoria (ensaios, casamentos, gestantes, famílias). |
| 3 | `fluxo_multi_step_de_orcamento` | Público | Funil multi-step de captação de orçamento. |
| 4 | `proposta_comercial_exclusiva` | Público | Página de proposta com aceite digital e pagamento de sinal. |
| 5 | `acesso_galeria_privada` | Cliente | Entrada na galeria via PIN. |
| 6 | `galeria_web_de_selecao_upsell` | Cliente | Seleção de fotos inclusas + cálculo/checkout de extras. |
| 7 | `loja_web_de_albuns_publicos_eventos` | Cliente | Loja pública de álbuns de eventos. |
| 8 | `dashboard_financeiro_web` | Admin | KPIs financeiros, saldo disponível, extrato CSV. |
| 9 | `crm_de_orcamentos_kanban` | Admin | CRM de orçamentos em Kanban. |
| 10 | `gestao_de_galerias_upload_em_lote` | Admin | Gestão e upload em lote de galerias. |

## 5. Componentes Base do Stitch

Definidos em `design/stitch/.../components/` (sticker sheets): `button`, `card`, `input-field`, `typography`.
Devem ser decompostos em átomos/moléculas em `src/presentation/components/`, sem lógica de negócio na UI (AGENTS.md §2.4).
