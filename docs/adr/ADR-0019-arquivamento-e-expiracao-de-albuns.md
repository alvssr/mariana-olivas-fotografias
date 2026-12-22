# ADR-0019 — Arquivamento de álbuns e preservação de pedidos

## Contexto

Álbuns vendidos precisam sair da vitrine e liberar espaço sem apagar evidências financeiras ou interromper entregas já contratadas. A expiração configurada no Admin é independente da data de pagamento.

Esta decisão complementa o ADR-0013 para o álbum inteiro e substitui a regra geral de bloqueio de originais comprados após a expiração no ADR-0007.

## Decisão

- O Admin consulta o impacto e confirma o arquivamento com o número de pedidos vinculados. A operação revalida esse número sob bloqueio. O álbum arquivado sai da vitrine e do gerenciador ativo. Nenhum pedido, item, valor, ID de mídia, transação ou evento de pagamento é regravado pela operação. Webhooks e conciliações continuam processando os mesmos pedidos.
- `expiresAt` pode ser omitido, alterado ou limpo. A partir do instante informado, a vitrine, as prévias públicas e novas compras são bloqueadas mesmo sem o job. O arquivamento manual usa o horário da operação ou a data de expiração já atingida.
- A entrega de mídias compradas continua por **sete dias corridos** após o fechamento do álbum ou o pagamento, o que ocorrer por último. Originais públicos exigem comprovante do pedido; originais privados continuam exigindo PIN e vínculo com a mídia. Disputas e estornos não liberam downloads. Cotas sem vínculo de compra não são entregas pós-fechamento.
- Mídias de pedidos abertos ou retentáveis e compras legadas sem data de pagamento confiável são preservadas por segurança. Para limpar o restante, o job reutiliza a fila transacional do ADR-0013 e só remove originais vinculados a PUTs emitidos pelo sistema depois de vencer o prazo do upload. O arquivamento, o plano simulado e as falhas têm registros de auditoria sem chaves de objetos, PINs ou dados dos compradores.

## Embasamento teórico e científico

*Snapshot* financeiro e *Transactional Outbox* (Fowler, *PoEAA*; Richardson, *Microservices Patterns*) separam evidências duráveis da limpeza física. Os bloqueios, no sentido de Kleppmann (*Designing Data-Intensive Applications*), serializam novas reservas e arquivamento. *Complete mediation* (Saltzer & Schroeder) mantém a autorização do download mesmo após a saída da vitrine. Sete dias dão ao comprador o mesmo prazo do comprovante de entrega do ADR-0018.

## Referências de implementação

[PostgreSQL: bloqueios de linha](https://www.postgresql.org/docs/current/explicit-locking.html), [Drizzle](https://orm.drizzle.team/) e [Cloudflare R2: URLs pré-assinadas](https://developers.cloudflare.com/r2/api/s3/presigned-urls/).

## Operação e consequências

- `npm run albums:cleanup -- --dry-run` lista ações planejadas e não altera banco nem storage. O modo padrão também é simulado.
- Agende `npm run albums:cleanup -- --apply` no agendador da instalação, por exemplo, uma vez por hora. A execução é idempotente, tenta novamente a fila após falhas e retorna código diferente de zero se houver falhas. A migration `0019_album_cleanup_upload_deadlines.sql` deve ser aplicada antes de habilitar o job.
- O histórico conserva IDs e valores mesmo após a remoção de arquivos. Pedidos não conclusivos e mídias legadas sem vínculo verificável podem exigir conciliação antes de qualquer remoção física.
