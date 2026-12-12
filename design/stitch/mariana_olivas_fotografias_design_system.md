---
name: "Mariana Olivas Fotografias"
description: "Sistema de design editorial, minimalista e sofisticado onde a fotografia é protagonista, ancorado em Verde Floresta Profundo e Prata Acetinado."
---

## Overview

O sistema de design de **Mariana Olivas Fotografias** traduz a estética de uma galeria editorial contemporânea para a web responsiva. A arquitetura visual privilegia respiro generoso, alinhamento estrutural preciso e tipografia serifada de alto contraste para dar protagonismo absoluto às fotografias.

- **Personalidade:** Editorial, intimista, atemporal e serena.
- **Público:** Casais, famílias, gestantes e clientes de retratos autorais que valorizam curadoria artística, atendimento personalizado e transparência na contratação.
- **Estilo:** Minimalismo editorial com bordas finas em prata (`1px`), superfícies limpas em branco puro e off-white mineral, e acentos pontuais em Verde Floresta Profundo.

## Colors

A paleta preserva integralmente os tokens da marca, equilibrando sobriedade botânica e neutralidade prateada:

- **Primary (`#1B3B2B`):** Verde Floresta Profundo, usado em botões de ação principal (CTAs), indicadores de etapa ativa e links de destaque. Hover em `#12291E`.
- **Secondary (`#9EA7AD`):** Prata Acetinado, usado em metadados sutis, ícones secundários e divisores discretos.
- **Border (`#D8DEE2`):** Prata Névoa, usado em bordas estruturais de `1px` nos cards de portfólio, campos de formulário e divisores de seção.
- **Soft Highlight (`#E8EFEA`):** Verde Sálvia Suave, aplicado para destacar pacotes selecionados, chips ativos e blocos de confirmação.
- **Background (`#F8F9F8`) & Surface (`#FFFFFF`):** Fundo mineral suave que sustenta superfícies brancas puras sem necessidade de sombras pesadas.

```yaml
colors:
  primary: "#1B3B2B"
  primary-hover: "#12291E"
  on-primary: "#FFFFFF"
  secondary: "#9EA7AD"
  on-secondary: "#181C1A"
  soft-highlight: "#E8EFEA"
  on-soft-highlight: "#1B3B2B"
  background: "#F8F9F8"
  on-background: "#181C1A"
  surface: "#FFFFFF"
  on-surface: "#181C1A"
  on-surface-muted: "#5C6661"
  surface-subtle: "#F1F4F2"
  border: "#D8DEE2"
  outline: "#9EA7AD"
  outline-variant: "#D8DEE2"
  error: "#BA1A1A"
  on-error: "#FFFFFF"
  success: "#1B3B2B"
  on-success: "#FFFFFF"
```

## Typography

A hierarquia tipográfica combina a expressividade clássica de **Cormorant Garamond** nos títulos editoriais com a clareza funcional de **Plus Jakarta Sans** na interface, formulários e textos corridos. Todos os níveis acima de `32px` possuem equivalente `-mobile` para leitura confortável em telas estreitas.

```yaml
typography:
  display-lg:
    fontFamily: "Cormorant Garamond"
    fontSize: 56px
    fontWeight: 400
    lineHeight: 62px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 38px
    letterSpacing: -0.3px
  display-md:
    fontFamily: "Cormorant Garamond"
    fontSize: 44px
    fontWeight: 400
    lineHeight: 50px
    letterSpacing: -0.3px
  display-md-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: -0.2px
  headline-lg:
    fontFamily: "Cormorant Garamond"
    fontSize: 36px
    fontWeight: 500
    lineHeight: 42px
    letterSpacing: -0.2px
  headline-lg-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 26px
    fontWeight: 500
    lineHeight: 32px
    letterSpacing: -0.1px
  headline-md:
    fontFamily: "Cormorant Garamond"
    fontSize: 28px
    fontWeight: 500
    lineHeight: 34px
    letterSpacing: -0.1px
  headline-sm:
    fontFamily: "Cormorant Garamond"
    fontSize: 22px
    fontWeight: 500
    lineHeight: 28px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0.1px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.2px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.2px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.4px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.8px
```

## Layout & Spacing

A estrutura adota grid fluido responsivo com largura máxima de conteúdo em `1320px` (dentro de viewport desktop `1440px`), margens laterais generosas e ritmo de espaçamento múltiplo de `4px` / `8px`.

- **Desktop (`>= 1024px`):** Grid de 12 colunas, margens laterais de `48px`–`64px`, respiro vertical amplo entre seções (`64px`–`96px`).
- **Tablet (`768px`–`1023px`):** Grid de 8 colunas, margens laterais de `32px`, galerias em 2 colunas.
- **Mobile (`< 768px`):** Coluna única fluida, margens laterais de `20px`, tipografia com sufixo `-mobile` nos títulos principais e empilhamento vertical limpo.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section-sm: 48px
  section-lg: 80px
  page-margin: 24px
```

## Elevation & Depth

A hierarquia visual é construída por **contraste tonal e bordas finas de baixa saturação**, sem sombras pesadas ou efeitos de vidro fosco (`backdrop-blur` não é usado em cabeçalhos ou cards).

- **Superfícies:** Cartões e painéis brancos (`#FFFFFF`) repousam sobre o fundo mineral `#F8F9F8` delimitados por bordas `1px solid #D8DEE2`.
- **Estado Selecionado:** Em vez de elevação por sombra, itens selecionados adotam preenchimento `#E8EFEA` com borda `1px solid #1B3B2B`.

## Shapes

As formas equilibram precisão editorial e suavidade contemporânea. Fotografias usam cantos retos ou levemente suavizados (`2px`–`4px`) para preservar o enquadramento original, enquanto botões, inputs e cards de fluxo usam raios discretos.

```yaml
rounded:
  none: 0px
  xs: 2px
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Transições são silenciosas, fluidas e discretas, respeitando `prefers-reduced-motion`. Apenas `opacity`, `transform` e cores sofrem transição.

```yaml
motion:
  state-change:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  image-reveal:
    duration: 320ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tom de voz:** Acolhedor, sereno, autoral e direto. Evita jargões técnicos excessivos ou adjetivos grandiloquentes.
- **Capitalização:** Sentence case em botões, rótulos e navegação; títulos editoriais em formato natural de frase.
- **Ações:** Verbos claros orientados ao próximo passo ("Solicitar Orçamento", "Explorar Galeria", "Continuar para Detalhes", "Assinar e Pagar Sinal").
- **Números e datas:** Padrão brasileiro (`R$ 3.800,00`, `14 de novembro de 2026`) com `tabular-nums` em valores financeiros e etapas.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
