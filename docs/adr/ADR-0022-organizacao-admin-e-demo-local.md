# ADR-0022 — Organização do admin e gravação local da demo

## Contexto

O painel reúne interfaces administrativas de áreas diferentes. A demonstração do projeto precisa poder ser gravada sem depender de um ambiente de produção.

## Decisão

Organizar a interface administrativa por domínio, com imports diretos. O ícone do painel fica em `shell/`; o cliente HTTP compartilhado fica em `presentation/http/`. Usar Playwright como dependência de desenvolvimento para capturar vídeo em um contexto Chromium novo, iniciado na aplicação local. A gravação fica em `tmp/demo/`, ignorado pelo Git.

## Embasamento teórico e referências

A organização por responsabilidade aplica a separação de interesses de Parnas (*On the Criteria To Be Used in Decomposing Systems into Modules*, 1972). A [gravação nativa do Playwright](https://playwright.dev/docs/videos) finaliza o vídeo ao fechar o contexto; o contexto novo não reutiliza cookies ou sessões do navegador pessoal.

## Consequências

O roteiro é manual e requer a instalação do Chromium do Playwright. A gravação deve usar um ambiente com dados fictícios, pois o vídeo captura o que aparece na página.
