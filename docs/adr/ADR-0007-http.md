# ADR-0007 — Rotas HTTP e autorização de originais

## Contexto

As rotas Next.js compartilham os contratos de aplicação e recebem chamadas externas repetidas.

## Decisão

Cada rota delega a um caso de uso que valida o DTO Zod. O container fornece as portas de autenticação e persistência. Os comandos recebem JSON e as consultas GET recebem parâmetros de URL. O painel e os comandos administrativos exigem JWT Bearer.

Detalhes, desbloqueio, checkout privado e download com PIN compartilham o limite da galeria, consumido antes do scrypt. O download exige pagamento confirmado no pedido vinculado à foto e à galeria, inclusive após estorno. No checkout público, o comprador gera um comprovante aleatório de 256 bits e o envia no corpo da requisição. A aplicação guarda apenas o SHA-256 do comprovante associado ao pedido. A autorização verifica o comprovante e o vínculo da foto com o pedido pago. Essa separação segue mediação completa e a orientação do OWASP API1 para autorização por recurso.

O endpoint administrativo `POST /api/admin/proposals/send` registra a transição para `SENT` e avança o orçamento para `PROPOSAL_SENT` na mesma transação. O bloqueio de linha serializa envios concorrentes. São aplicadas a máquina de estados do domínio (Martin, Clean Architecture) e a atomicidade da transação (Kleppmann, Designing Data-Intensive Applications).

Detalhes, desbloqueio, seleção, compra e download recusam galerias a partir de `expiresAt` com HTTP 403. Álbuns públicos expirados ficam fora da vitrine. O download privado usa a mesma verificação de PIN do desbloqueio, com uma única chamada ao hasher após a consulta da cota no Redis. Essas regras aplicam a mediação completa e a limitação de tentativas do OWASP ASVS.

O webhook verifica o token Asaas antes de interpretar o corpo. Dentro da transação, o PostgreSQL serializa a consulta por evento com um bloqueio consultivo até o commit.

## Embasamento teórico e científico

Martin, Clean Architecture (2017), fundamenta a separação de adaptadores. A mediação completa de Saltzer e Schroeder (1975) e OWASP API1 orientam a verificação de cada download. Kleppmann, Designing Data-Intensive Applications (2017), descreve corridas entre leitura e escrita concorrentes.

## Referência open-source e mercado

Next.js App Router, Zod, jose, Redis e Drizzle com PostgreSQL já integram o projeto.

## Consequências e trade-offs

Álbuns públicos em `READY` oferecem prévias. A compra começa em `DELIVERED`. Cada foto tem uma reserva exclusiva, atribuída sob bloqueio de linha antes da cobrança. Uma rejeição definitiva da criação ou um estorno confirmado libera as fotos daquele pedido. Uma notificação de atraso pode ser seguida de pagamento, por isso ela mantém a reserva.

A galeria privada acumula as fotos inclusas persistidas entre seleções. Uma transação serializa a alocação por galeria. Numa seleção mista, as fotos incluídas são liberadas na reserva e o pedido aguarda pagamento apenas das extras. Seleções gratuitas antigas podem ser validadas novamente na retentativa, respeitando a cota restante.

O estorno e a emissão de novos links para pedidos pagos são serializados pelo mesmo pedido. URLs já emitidas continuam utilizáveis até seu vencimento no R2. A migração preserva vínculos existentes e reserva fotos de pedidos legados ativos. Cobranças legadas já emitidas para a mesma foto exigem conciliação.

Tentativas inválidas podem bloquear temporariamente outros visitantes da mesma galeria. O comprador deve guardar o comprovante de download. Compras públicas anteriores à migração precisam de reemissão autorizada do comprovante. Colisões no hash do bloqueio podem enfileirar eventos distintos, que continuam identificados pelo ID completo.

O seed usa IDs fixos e ignora conflitos para preservar edições locais. Com o schema aplicado e DATABASE_URL de desenvolvimento exportada, execute `npm run seed`. A galeria `demo-private` usa PIN de demonstração `246810`. As chaves de mídia e URLs de portfólio são ilustrativas.
