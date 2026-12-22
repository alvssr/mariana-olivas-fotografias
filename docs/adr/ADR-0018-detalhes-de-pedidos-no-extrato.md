# ADR-0018 — Detalhes de pedidos no extrato

## Contexto

O extrato apresenta transações resumidas. A conciliação precisa dos itens, valores da compra e eventos do pedido associado; depois da liquidação, o estúdio pode reenviar o acesso às mídias.

## Decisão

- Carregar os detalhes sob demanda em rota administrativa sem cache, validando o vínculo entre pedido e transação. Exibir somente o e-mail já persistido para o comprador.
- Registrar no fechamento o desconto em centavos e, no estorno, a data do evento. O líquido é o total da compra após desconto, sem deduzir taxas do gateway. Pedidos legados sem desconto registrado mostram bruto e desconto como indisponíveis; estornos legados preservam o estado conhecido.
- Reutilizar o e-mail transacional e a tela de recuperação. O reenvio emite um comprovante opaco de sete dias, independente do comprovante original, persistido somente pelo hash. Usar o limite de reenvios existente e o endereço do pedido, sem aceitá-lo do navegador. A recuperação revalida pagamento, disputa e anonimização; o download mantém as verificações por mídia, galeria e PIN.

## Embasamento teórico e científico

Fowler (*PoEAA*, Money) fundamenta o registro em centavos no fechamento. Kleppmann (*DDIA*, transações e isolamento) fundamenta a leitura sob o bloqueio utilizado pela conciliação. Saltzer & Schroeder (*complete mediation*) e [OWASP API1](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/) fundamentam revalidar o vínculo e a autorização a cada acesso.

## Referências de implementação

[HTML Dialog](https://html.spec.whatwg.org/multipage/interactive-elements.html#the-dialog-element), [Drizzle](https://orm.drizzle.team/) e [Resend](https://resend.com/docs/api-reference/emails/send-email), já adotados pelo projeto.

## Consequências e trade-offs

O reenvio se aplica a pedidos de mídia com cobrança liquidada e e-mail registrado, em instalações com envio configurado. Comprovantes expirados permanecem inutilizáveis no armazenamento de idempotência até sua limpeza. A migração é aditiva; não estima preços históricos.
