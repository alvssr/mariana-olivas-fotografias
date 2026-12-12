# ADR-0007 — Rotas HTTP e autorização de originais

## Contexto

As rotas Next.js compartilham os contratos de aplicação e recebem chamadas externas repetidas.

## Decisão

Cada rota delega a um caso de uso que valida o DTO Zod. O container fornece as portas de autenticação e persistência. Os comandos recebem JSON e as consultas GET recebem parâmetros de URL. O painel e os comandos administrativos exigem JWT Bearer.

Desbloqueio, checkout privado e download com PIN compartilham o limite da galeria. O download exige pagamento confirmado no pedido vinculado à foto e à galeria, inclusive após estorno. Na loja pública o cliente precisa apresentar o ID aleatório do pedido como comprovante de acesso.

O webhook verifica o token Asaas antes de interpretar o corpo. Dentro da transação, o PostgreSQL serializa a consulta por evento com um bloqueio consultivo até o commit.

## Embasamento teórico e científico

Martin, Clean Architecture (2017), fundamenta a separação de adaptadores. A mediação completa de Saltzer e Schroeder (1975) e OWASP API1 orientam a verificação de cada download. Kleppmann, Designing Data-Intensive Applications (2017), descreve corridas entre leitura e escrita concorrentes.

## Referência open-source e mercado

Next.js App Router, Zod, jose, Redis e Drizzle com PostgreSQL já integram o projeto.

## Consequências e trade-offs

Tentativas inválidas podem bloquear temporariamente outros visitantes da mesma galeria. O ID do pedido público deve permanecer confidencial. Colisões no hash do bloqueio podem enfileirar eventos distintos, que continuam identificados pelo ID completo.

O seed usa IDs fixos e ignora conflitos para preservar edições locais. Com o schema aplicado e DATABASE_URL de desenvolvimento exportada, execute `npm run seed`. A galeria `demo-private` usa PIN de demonstração `246810`. As chaves de mídia e URLs de portfólio são ilustrativas.
