# ADR-0016 — Editor visual de enquadramento

## Contexto

A mesma foto pode exigir recortes diferentes no Hero e no Sobre. O ajuste precisa aparecer no Admin antes da publicação.

## Decisão

O Hero e o Sobre armazenam enquadramentos independentes com o mesmo contrato. A migração adiciona uma coluna anulável para o Sobre. Sem enquadramento salvo, a Home mantém o Hero ajustado à área e o Sobre preenchendo a área.

O editor aplica as proporções responsivas da Home e as mesmas propriedades de ajuste, posição e zoom. Arrastar altera o foco conforme o deslocamento possível da foto em cada eixo. A opção Original usa a proporção intrínseca da imagem. O preset Retrato posiciona o foco em 50% na horizontal e 30% na vertical. O slider vai até 3x para preservar o intervalo já aceito pelo Hero.

O gerenciador editorial compõe formulários controlados para Hero, Sobre e Rodapé. Um hook mantém o rascunho e a última resposta persistida como base de comparação, além de coordenar as confirmações de upload e publicação. O editor visual mantém o estado transitório do arraste e aplica o helper de enquadramento compartilhado com a Home.

## Embasamento teórico e científico

A separação entre apresentação e persistência segue Robert C. Martin em *Clean Architecture*. Um cálculo de enquadramento compartilhado evita divergências entre a prévia e a publicação.

## Referência open-source e mercado

O editor usa Pointer Events e as propriedades CSS de `object-fit`, `object-position` e `transform-origin` disponíveis nos navegadores.

## Consequências e trade-offs

A proporção da prévia acompanha o viewport atual e é independente do ajuste persistido. No desktop, textos extensos podem ultrapassar a altura da foto do Hero, cuja proporção permanece estável. A publicação continua em um único PATCH confirmado pelo usuário.
