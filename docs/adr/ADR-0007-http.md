# ADR-0007 — Rotas HTTP e autorização de originais

> **Nota de evolução (2026-12-18):** a semântica de status de álbum e a descoberta unificada foram revisadas pelo ADR-0008; o fluxo de propostas por link/PIN/versionamento pelo ADR-0009; o feedback pós-download pelo ADR-0010. Onde houver conflito, prevalecem os ADRs mais recentes. Referências a `READY`/`DELIVERED` descrevem o comportamento legado até a migração para `PUBLISHED`.

## Contexto

As rotas Next.js compartilham os contratos de aplicação e recebem chamadas externas repetidas.

## Decisão

Cada rota delega a um caso de uso que valida o DTO Zod. O container fornece as portas de autenticação e persistência. Os comandos recebem JSON e as consultas GET recebem parâmetros de URL. O painel e os comandos administrativos exigem JWT Bearer.

Detalhes, desbloqueio, checkout privado e download com PIN compartilham o limite da galeria para novas verificações. O download exige pagamento confirmado no pedido vinculado à foto e à galeria, inclusive após estorno. No checkout público, o comprador gera um comprovante aleatório de 256 bits e o envia no corpo da requisição. A aplicação guarda apenas o SHA-256 do comprovante associado ao pedido. A autorização pública verifica o comprovante, a galeria e a inclusão da foto em `orders.photo_ids` no pedido de álbum. O estado do pedido determina se o download está liberado. O agregado `Order` já persiste a seleção da compra e a máquina de estados (Fowler, Domain Model). Essa separação segue mediação completa e a orientação do OWASP API1 para autorização por recurso.

O endpoint administrativo `POST /api/admin/proposals/send` registra a transição para `SENT` e avança o orçamento para `PROPOSAL_SENT` na mesma transação. O bloqueio de linha serializa envios concorrentes. São aplicadas a máquina de estados do domínio (Martin, Clean Architecture) e a atomicidade da transação (Kleppmann, Designing Data-Intensive Applications).

Álbuns públicos expirados ficam fora da vitrine; as exceções de entrega pós-fechamento seguem o ADR-0019. Uma verificação bem-sucedida de PIN de álbum ou proposta permite reutilizar a mesma prova por 300 segundos entre instâncias que compartilham Redis e `JWT_SECRET`. A chave Redis é derivada por HMAC, vinculada ao cliente, ao recurso e ao hash vigente, sem armazenar o PIN nem renovar o prazo a cada acesso. Cada nova tentativa passa pelo limite antes do hasher. Cada download continua verificando os direitos sobre o arquivo. Essas regras aplicam a mediação completa e a limitação de tentativas do OWASP ASVS.

Login, PIN e operações públicas de escrita só usam o IP do header sobrescrito pelo proxy HTTPS (`ASAAS_TRUSTED_CLIENT_IP_HEADER`, ADR-0024). Sem um endereço válido nesse header, os limites usam um bucket compartilhado.

O webhook verifica o token Asaas antes de interpretar o corpo. O PostgreSQL reivindica o ID do evento por chave única; webhook e checkout bloqueiam o pedido antes de gravar ou reutilizar a transação. Se o checkout perdeu a resposta, o webhook consulta a cobrança por referência do pedido e confere ID e valor antes de registrar a transação. Essa serialização preserva a idempotência descrita por Kleppmann.

O cancelamento administrativo só atualiza o pedido e libera as reservas depois de o Asaas confirmar a remoção da cobrança. Pagamento já registrado no Asaas ou um evento financeiro incompatível com cancelamento local exige conciliação explícita (HTTP 409). A chamada ao provedor ocorre sob o bloqueio do pedido; se a resposta se perder, a leitura do mesmo ID confirma a remoção ou mantém a reserva.

O chargeback suspende a entrega. Somente uma confirmação posterior do ciclo atual a restabelece: o Asaas deve indicar reversão ou ter emitido o aviso de repasse pendente antes da liquidação. A ordem é determinada pelo horário da notificação no provedor, não pelo horário de chegada nem pela data de pagamento original. Links vigentes voltam a autorizar a entrega dentro do prazo original.

## Embasamento teórico e científico

Martin, Clean Architecture (2017), fundamenta a separação de adaptadores. A mediação completa de Saltzer e Schroeder (1975) e OWASP API1 orientam a verificação de cada download. Kleppmann, Designing Data-Intensive Applications (2017), descreve corridas entre leitura e escrita concorrentes.

## Referência open-source e mercado

Next.js App Router, Zod, jose, Redis e Drizzle com PostgreSQL já integram o projeto. O contrato do provedor está documentado em [eventos de pagamento](https://docs.asaas.com/docs/payment-events) e [remoção de cobrança](https://docs.asaas.com/reference/delete-payment) do Asaas.

## Consequências e trade-offs

Álbuns públicos em `READY` oferecem prévias. A compra começa em `DELIVERED`. Pedidos públicos independentes podem incluir a mesma foto. O checkout preserva a idempotência por chave e comprovante, e o webhook altera apenas o estado financeiro do pedido público correspondente. Nas galerias privadas, uma rejeição definitiva ou um estorno confirmado libera a reserva das fotos extras daquele pedido. Uma notificação de atraso mantém essa reserva, pois pode ser seguida de pagamento.

A galeria privada acumula as fotos inclusas persistidas entre seleções. Uma transação serializa a alocação por galeria. Numa seleção mista, as fotos incluídas são liberadas na reserva e o pedido aguarda pagamento apenas das extras. Seleções gratuitas antigas podem ser validadas novamente na retentativa, respeitando a cota restante.

O estorno e a emissão de novos links para pedidos pagos são serializados pelo mesmo pedido. URLs já emitidas continuam utilizáveis até seu vencimento no provedor de armazenamento (ADR-0006). A migração `0003_public_photo_rights_by_order.sql` preserva as listas existentes, completa vínculos legados quando o pedido de álbum e a foto pertencem à mesma galeria pública e limpa as reservas globais dessas galerias. Um pedido estornado continua inelegível mesmo se chegar uma confirmação atrasada.

Tentativas inválidas podem bloquear temporariamente outros visitantes da mesma galeria. O comprador deve guardar o comprovante de download. Pedidos públicos antigos sem hash de comprovante precisam de reemissão autorizada. Colisões no hash do bloqueio podem enfileirar eventos distintos, que continuam identificados pelo ID completo.

O seed usa IDs fixos e ignora conflitos para preservar edições locais. Com o schema aplicado e DATABASE_URL de desenvolvimento exportada, execute `npm run seed`. A galeria `demo-private` usa PIN de demonstração `246810`. As chaves de mídia e URLs de portfólio são ilustrativas.
