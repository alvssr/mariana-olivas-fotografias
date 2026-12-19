# ADR-0013 — Exclusão transacional de álbuns e mídias

## Contexto

O banco de dados e o bucket privado têm transações independentes. Uma exclusão concorrente com compra ou reserva podia apagar o original antes de o banco rejeitar a remoção dos registros.

## Decisão

A migration `drizzle/0010_gallery_media_cleanup.sql` cria a fila persistente de chaves. A exclusão bloqueia o álbum e as mídias, verifica os direitos de acesso e registra as chaves na mesma transação que remove os registros. Compras públicas mantêm um bloqueio compartilhado sobre o álbum até persistir o pedido, pois os direitos ficam no pedido. Cotas e reservas privadas continuam protegidas pelo bloqueio das mídias.

Após o commit, a aplicação remove os objetos em lotes e confirma na fila as chaves removidas. Falhas mantêm as chaves pendentes. O log `admin.gallery-media.cleanup-pending` registra o identificador do álbum sem listar chaves.

## Embasamento teórico e científico

O padrão *Transactional Outbox* (Richardson, *Microservices Patterns*) mantém a intenção de limpeza junto à alteração do banco. Transações e bloqueios (Kleppmann, *Designing Data-Intensive Applications*) permitem revalidar direitos antes da remoção de registros.

## Referência open-source e mercado

O repositório usa [bloqueios de linha do PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html) via Drizzle e a operação `DeleteObject` da API compatível com S3 via Cloudflare R2.

## Consequências e trade-offs

O DELETE confirma a remoção dos registros mesmo se o storage estiver temporariamente indisponível. Para retomar a limpeza, repita o DELETE autenticado do álbum, ou o mesmo DELETE de mídia com seus IDs. Uma repetição pode retornar `404` para o recurso já removido e ainda assim processar as chaves pendentes. O processamento pode repetir uma exclusão caso a confirmação no banco falhe após o storage remover o objeto.
