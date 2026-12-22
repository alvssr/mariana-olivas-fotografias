# ADR-0021 — Semântica visual financeira e marca d’água das prévias

- **Status:** Implementado
- **Relacionados:** ADR-0002, ADR-0006, ADR-0017 e ADR-0018

## Contexto

No Extrato Recente, apenas cobranças liquidadas se distinguiam visualmente. Disputas apareciam no histórico do pedido, e a participação por origem no resumo era apenas numérica. As prévias usavam uma textura de dois traços fixos e permitiam editar o texto no upload.

## Decisão

- Usar selos com fundo suave, borda, ícone e rótulo: verde para liquidação, âmbar para pendência, violeta para reembolso e vermelho para falha, cancelamento e disputa. “Em disputa” complementa o status persistido; o indicador no JSON do extrato vem do pedido já associado à cobrança. Filtros, CSV e totais preservam os estados e cálculos existentes.
- Distinguir Álbuns e produtos em azul-ardósia e Fotos extras (upsell) em verde-petróleo, com ícones de livro e foto com sinal de adição. No Resumo por Origem, a barra usa o mesmo acento do gráfico de rosca e acompanha a porcentagem visível da receita bruta. Pacotes e ensaios continuam uma origem separada.
- Fixar a marca de estúdio no pipeline `sharp-svg`: `MARIANA OLIVAS FOTOGRAFIAS`, diagonal a `-8°`, escala de `85%` da largura tipográfica da prévia, opacidade de grupo `0.27`, passo vertical de `120 px` entre linhas e traço `#2C4A3E`. Em imagens muito baixas, limitar a escala à altura disponível para evitar corte.
- Manter halo `auto-luminance` habilitado. A cor do halo (preto ou branco) é escolhida pela luminância sRGB amostrada sob cada glifo na imagem orientada e redimensionada. A composição continua usando caminhos SVG, sem fontes instaladas.

## Embasamento teórico e científico

[WCAG 2.2](https://www.w3.org/TR/WCAG22/) fundamenta a redundância de texto e cor (1.4.1), o mínimo de `4,5:1` para texto pequeno (1.4.3) e de `3:1` para os indicadores gráficos (1.4.11). A luminância relativa sRGB também fundamenta a escolha adaptativa do halo. A separação entre apresentação, estados financeiros e composição da prévia segue *On the Criteria To Be Used in Decomposing Systems into Modules* (Parnas, 1972).

## Referências de implementação e mercado

[Google Stitch](../../design/stitch/dashboard_financeiro_web/code.html) para a hierarquia e as superfícies do painel e [Sharp](https://sharp.pixelplumbing.com/api-composite/) para composição SVG sobre a prévia rasterizada.

## Consequências e trade-offs

O processamento usa um buffer RGB limitado às dimensões da prévia para medir o fundo. A marca é aplicada em novas derivações; as prévias existentes mantêm a versão já gravada. O upload adota o texto fixo do estúdio, e o campo legado `watermarkText` enviado por clientes antigos é ignorado pelo schema. Os originais continuam separados da transformação.
