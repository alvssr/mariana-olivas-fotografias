# ADR-0015 — Agenda pública e enquadramento do Hero

## Contexto

A vitrine precisa refletir as datas em negociação e os compromissos já registrados. A área da foto também precisa se adaptar à altura da tela e ao enquadramento editorial.

## Decisão

- A agenda lê o mês solicitado direto do banco. Aceite da proposta ou lead ganho ocupa o dia. Proposta vigente enviada, visualizada ou em contraproposta deixa o dia pendente enquanto o lead não estiver perdido. A ocupação tem prioridade se houver mais de um registro na data.
- A API retorna somente dias e estados. Datas são agrupadas pelo dia ISO gravado pelo formulário. O dia corrente usa o fuso do estúdio em São Paulo.
- A Home consulta a API sem cache ao abrir, trocar de mês ou voltar à aba. Enquanto a aba está visível, consulta novamente a cada 15 segundos.
- O conteúdo editorial armazena foco horizontal e vertical em porcentagem, zoom e modo de ajuste da imagem. O padrão para registros existentes preserva a imagem inteira.

## Embasamento teórico e científico

Kleppmann, em *Designing Data-Intensive Applications*, descreve o custo de consistência de manter dados derivados em sincronia. Consultar as transações já gravadas evita duplicar o estado da reserva. A separação entre projeção e interface segue Martin em *Clean Architecture*.

## Referência open-source e mercado

Next.js App Router, Drizzle/PostgreSQL e as propriedades CSS de ajuste e posicionamento de imagens.

## Consequências e trade-offs

A leitura seguinte à gravação já reflete a mudança. Uma aba aberta pode levar até o próximo ciclo de atualização para exibi-la. O calendário informa disponibilidade por dia. O fluxo comercial atual continua responsável pela confirmação do serviço.
