# ADR-0023 — Horário do lead e termos da proposta

## Contexto

O lead informa preferências e horário previsto. A proposta comercial define o serviço contratado; endereço, horário, escopo e condições podem mudar durante a negociação.

## Decisão

- Guardar o horário previsto opcional como `HH:mm` local, separado da data. Local e horário negociados são gravados com os termos da proposta. O texto original do lead continua restrito ao CRM.
- Guardar os termos de serviço em um objeto validado pelo mesmo esquema Zod no CRM e na API. Os prazos em dias úteis são distintos do prazo legado, cuja unidade não foi especificada como dias úteis.
- Deslocamento e outros adicionais são linhas comerciais separadas. A hora extra é uma tarifa opcional em centavos e não compõe o total até ser contratada como item.

## Embasamento teórico e científico

A separação entre captação e contrato preserva a origem dos dados (Martin, *Clean Architecture*) e reduz a divulgação de dados além do necessário (Cavoukian, *Privacy by Design*). Valores em centavos e um único cálculo do plano seguem o ADR-0005.

## Referência open-source e mercado

Zod e Drizzle/PostgreSQL, já adotados no projeto. A organização visual segue `design/stitch/proposta_comercial_exclusiva`.

## Consequências e trade-offs

A migration `0023` é aditiva, sem preenchimento retroativo. Propostas antigas continuam usando os prazos, valores e textos originalmente gravados. Na edição de uma proposta antiga, o valor combinado começa no campo de deslocamento, pois os dois componentes não podem ser inferidos. Os termos comerciais permanecem na proposta e não criam etapas de cobrança ou entrega.
