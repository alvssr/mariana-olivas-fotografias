# ADR-0014 — PIN e respostas de propostas

## Contexto

O ADR-0009 requer PIN no acesso do cliente e atualização atômica da proposta e do lead. Os links existentes usam o código público ou o ID da proposta. Há registros enviados antes da introdução do PIN.

## Decisão

- A migração `0011_proposal_pin.sql` adiciona o hash do PIN. O primeiro envio gera um PIN aleatório alfanumérico de seis caracteres. O admin também pode emitir um novo PIN para propostas já enviadas e deve entregá-lo separadamente do link.
- As rotas públicas recebem o PIN no cabeçalho `X-Proposal-Pin`. A leitura administrativa usa a autenticação estabelecida. Aceite e contraproposta verificam o PIN, inclusive ao recuperar um aceite idempotente.
- As tentativas usam o mesmo limite por proposta em todas as rotas. A resposta do cliente e a mudança de etapa do lead são gravadas na mesma transação. A reserva do aceite impede contrapropostas enquanto a cobrança está sendo processada.
- As métricas tratam propostas abertas com validade passada como expiradas.

## Embasamento teórico e científico

A autorização em cada operação e a negação por padrão seguem os princípios de mediação completa e fail-safe defaults de Saltzer e Schroeder (1975). A gravação da proposta e do lead aplica a atomicidade descrita por Kleppmann em *Designing Data-Intensive Applications*.

## Referência open-source e mercado

A implementação reutiliza o hasher scrypt, o limitador Redis, o Drizzle ORM e a autenticação administrativa existentes.

## Consequências e trade-offs

Propostas anteriores à migração precisam de um PIN emitido pelo admin para voltar a abrir ao cliente. A emissão retorna o PIN em claro uma vez na resposta administrativa. A emissão seguinte invalida o PIN anterior.
