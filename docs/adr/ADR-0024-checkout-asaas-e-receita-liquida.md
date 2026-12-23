# ADR-0024 — Checkout interno Asaas e receita após tarifas

- **Status:** Implementado
- **Relacionados:** ADR-0005, ADR-0007, ADR-0017, ADR-0021

## Contexto

O carrinho de álbuns e o sinal de proposta dependiam da fatura externa. O indicador de receita líquida do painel descontava estornos, mas não conciliava as tarifas do provedor.

## Decisão

- Usar [`GET/POST /customers`](https://docs.asaas.com/docs/criando-um-cliente) e [`POST /payments`](https://docs.asaas.com/reference/criar-nova-cobranca), com `externalReference` igual ao ID do pedido. Serializar o cadastro por pagador e gravar apenas o `asaasCustomerId` no armazenamento de idempotência, com chave derivada autenticada do CPF/CNPJ e do e-mail quando informados. Reutilizar apenas um cadastro que corresponda aos dados fornecidos. Se o CPF/CNPJ já tiver outro e-mail, criar um cadastro separado sem alterar o contato anterior, para evitar enviar notificações ao destinatário errado.
- Recuperar instruções em [`/payments/{id}/pixQrCode`](https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix) e [`/payments/{id}/identificationField`](https://docs.asaas.com/reference/obter-linha-digitavel-do-boleto); abrir o PDF do boleto apenas como opção complementar.
- Para [cartão direto](https://docs.asaas.com/reference/criar-cobranca-com-cartao-de-credito), receber PAN e CVV por HTTPS e encaminhá-los somente ao Asaas. O IP vem de um header sobrescrito pelo proxy de confiança; a origem não pode ser acessível diretamente. Não usar dados de cartão em chaves de idempotência, estado persistido, cache, logs ou respostas. Não guardar cartão para uso futuro; a [tokenização](https://docs.asaas.com/reference/tokenizacao-de-cartao-de-credito) também exigiria os dados sensíveis no servidor neste fluxo.
- De 2 a 12 parcelas, repassar a tarifa estimada do cartão ao cliente. Usar [`POST /payments/simulate`](https://docs.asaas.com/reference/simulador-de-vendas) para simular o total com acréscimo e conferir o valor líquido. Mostrar taxa e total antes da confirmação e recalcular sobre o preço validado no servidor. Persistir a taxa como item do pedido. Enviar `installmentCount` e `installmentValue` quando a divisão for exata; usar `totalValue` quando a última parcela absorver centavos. Cartão à vista, Pix e boleto mantêm o preço-base.
- [Webhooks](https://docs.asaas.com/docs/webhook-para-cobrancas) autenticados por `asaas-access-token` registram o ID do evento e as transições em uma transação. O status de criação não libera mídias. Para parcelamentos, conferir os pagamentos em [`GET /installments/{id}/payments`](https://docs.asaas.com/docs/criar-uma-cobranca-parcelada), validando pedido, valor e grupo; apenas um lançamento representa o pedido. Um estorno de parte das parcelas suspende a entrega; o estorno de todas conclui a reversão.
- Gravar `netValue` (soma das parcelas quando aplicável) em `transactions.gateway_net_cents`, com a migration `0024`. O painel usa apenas pagamentos confirmados, sem estorno final nem disputa, com valor líquido informado, e sinaliza a quantidade sem esse dado. Um recebimento pode atualizar a tarifa registrada na confirmação. Esse indicador é receita após tarifas, sem representar o saldo sacável ou o prazo de repasse da conta.
- Gravar o telefone já informado pelo comprador no pedido de mídias (`0025`), disponibilizando-o apenas nos detalhes administrativos para atendimento e entrega. A anonimização remove telefone e e-mail. Para pedidos de mídia legados, consultar o Asaas e conferir tanto a referência quanto o e-mail antes de usar o telefone. Sem número verificado, manter a opção de copiar o link quando a entrega estiver autorizada.

## Embasamento e consequências

Usar `Money` em centavos (Fowler, *Patterns of Enterprise Application Architecture*) e transações/locks do PostgreSQL (Kleppmann, *Designing Data-Intensive Applications*). Validar fronteiras e minimizar dados conforme OWASP ASVS e LGPD. O cartão direto coloca o servidor, o proxy e a página de pagamento no escopo da avaliação PCI DSS; este código não é certificação. A tarifa da conta pode mudar e a simulação não é garantia do valor efetivamente recebido: o painel usa o valor reportado pelo Asaas.

Cobranças antigas sem `netValue` não recebem estimativas retroativas. Eventuais cobranças antigas de cartão que ainda dependam da fatura hospedada devem ser tratadas no Asaas. Em timeout ambíguo do cartão, a aplicação consulta a cobrança pela referência e mantém a reserva enquanto não houver resolução; não tenta outro débito automaticamente.

## Validação no Sandbox

1. Aplique `0024` e `0025` e configure `ASAAS_BASE_URL=https://api-sandbox.asaas.com/v3`, `ASAAS_API_KEY`, `ASAAS_WEBHOOK_SECRET` e `REDIS_URL` no servidor. Para Pix, configure a chave Pix da conta Sandbox. Não use dados reais. Em ambiente com instrumentação, exclua corpos de pagamento e URLs de busca de clientes dos logs e traces (`NEXT_OTEL_FETCH_DISABLED=1` desativa os spans de `fetch` do Next).
2. Use `APP_URL` HTTPS e configure `ASAAS_TRUSTED_CLIENT_IP_HEADER` para um header sobrescrito pelo proxy com um único IPv4/IPv6 do pagador. Proteja a origem do acesso direto. Sem essa configuração, o cartão não processa.
3. Configure o webhook para `https://<app>/api/webhooks/payments` com o mesmo segredo e os eventos de criação, confirmação, recebimento, vencimento, estorno, captura recusada, análise de risco reprovada e chargeback. A chave da API precisa de leitura/escrita de clientes e pagamentos, além de `INSTALLMENT:WRITE` para cancelamento administrativo de parcelamento.
4. No carrinho e em uma proposta de teste, verifique Pix (QR Code, cópia e confirmação) e boleto (linha digitável, vencimento e PDF). Use a ação [Confirmar o pagamento no Sandbox](https://docs.asaas.com/reference/confirmar-pagamento) e confira a atualização no checkout.
5. Use os [cartões de Sandbox do Asaas](https://docs.asaas.com/docs/testando-pagamento-com-cart%C3%A3o-de-cr%C3%A9dito). Confira o total antes do envio, o acréscimo a partir de 2×, a recusa com opção de tentar outro cartão ou Pix, e o indicador bruto/tarifas/líquido no painel. Reenvie um evento e confirme que não há nova baixa nem liberação duplicada.
6. No Extrato Recente, abra o pedido pago, gere o link de entrega e verifique se a ação de WhatsApp abre o número que foi informado na compra, com o DDI 55 e o link preenchido.

### Recuperação do webhook

No Sandbox, configure o webhook para o mesmo ambiente e banco em que o pedido foi criado. Um evento autenticado de cobrança externa recebe `200` com `ignored: true`; um pedido reconhecido do checkout cuja cobrança não pôde ser conciliada também recebe `200` com `reconciliationRequired: true` e registra o alerta `payment.reconciliation_required` nos logs, evitando retentativas infinitas. Nesse caso, confira o destino e a referência do pedido antes de reprocessar o evento manualmente.

Nos [Logs de Webhooks](https://docs.asaas.com/docs/logs-de-webhooks), confira a URL e o corpo da última resposta. Após corrigir a causa, use [Remover penalização](https://docs.asaas.com/reference/remover-penalizacao-webhook) se a fila ainda estiver ativa, ou [reative a fila](https://docs.asaas.com/docs/como-reativar-fila-interrompida) se estiver interrompida. Verifique `200` também para uma cobrança reconhecida e confirme que o pedido foi atualizado.
