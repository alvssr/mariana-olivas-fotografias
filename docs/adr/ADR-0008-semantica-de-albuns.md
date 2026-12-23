# ADR-0008 — Semântica de Álbuns, Publicação e Descoberta Unificada

- **Status:** Aprovado
- **Data:** 2026-12-18
- **Substitui parcialmente:** ADR-0007 (semântica de status e entrega)
- **Relacionados:** ADR-0005, ADR-0006, ADR-0009, ADR-0010

## Contexto

O modelo anterior tratava `READY` e `DELIVERED` como etapas distintas de disponibilização, o que criava ambiguidade entre "publicar" e "entregar". Também misturava a operação de álbuns públicos de eventos, vendidos por foto, com a de álbuns privados, contratados por cota. A descoberta estava fragmentada entre páginas de loja e de acesso privado.

## Decisão

### 1. Status único de ativação: `PUBLISHED` (Publicado)

O ciclo de vida do álbum passa a ter um único status de ativação:

| Status | Significado | Visibilidade |
| --- | --- | --- |
| `DRAFT` | Rascunho em preparação | Interno |
| `PROCESSING` | Upload/processamento de derivados em andamento | Interno |
| `PUBLISHED` | Álbum ativo e visível conforme a regra de privacidade do tipo | Público ou privado |
| `ARCHIVED` | Fora de operação, preservado para histórico | Interno |
| `EXPIRED` | Prazo encerrado; acesso e compra bloqueados | Interno |

Regras:

- `PUBLISHED` é o **único** status que ativa um álbum para clientes. Não existe um segundo estado de "entregue".
- "Publicar" e "entregar" passam a ser o mesmo evento de negócio: a ativação do álbum.
- Em álbum público, `PUBLISHED` significa listado na descoberta unificada.
- Em álbum privado, `PUBLISHED` significa disponível para desbloqueio por PIN, não exposto publicamente.
- `READY` e `DELIVERED` deixam de ser estados de negócio válidos. Até a migração do código legado, ambos devem ser interpretados como `PUBLISHED`, sem criar novos fluxos de "entrega".

### 2. Álbuns públicos de eventos

- Não utilizam cota de fotos inclusas em pacote.
- A venda é feita por **valor unitário por foto**.
- Todas as imagens públicas e todas as prévias ampliadas no lightbox exibem **marca d'água**.
- O original sem marca d'água só é liberado após a compra confirmada da foto, por URL assinada de curta duração.
- O direito de download é vinculado ao pedido pago que contém a foto.

### 3. Álbuns privados — Variante B (cota + excedente)

- O cliente recebe uma **cota contratada** de fotos inclusas.
- Pode selecionar livremente além da cota; a seleção não é bloqueada no limite.
- Ao exceder a cota, o sistema calcula automaticamente a diferença pelo **valor unitário de excedente** e gera o checkout das fotos extras.
- Fotos inclusas já utilizadas permanecem consumidas entre seleções.
- Todos os valores são calculados em centavos inteiros (`Money`), sem ponto flutuante.

### 4. PIN de álbum privado

- A criação e a troca exigem pelo menos 6 caracteres alfanuméricos, rejeitando sequências numéricas e repetições fracas. O desbloqueio preserva PINs numéricos legados.
- O PIN é armazenado apenas como hash forte, comparado em tempo constante e nunca registrado em logs ou URLs.
- O PIN de álbum privado é independente do PIN alfanumérico de propostas comerciais (ADR-0009).

### 5. Descoberta unificada

- A página `/galeria` concentra a descoberta de álbuns públicos.
- Há uma barra de pesquisa por **nome do evento**.
- Álbuns públicos aparecem com títulos claros de evento e são acessados diretamente.
- Álbuns privados têm um link dedicado `/galeria/[id]` com desbloqueio por PIN, sem busca por nome ou link no menu público.
- Na tela de desbloqueio, o link autoriza apenas a capa com marca d'água escolhida pelo estúdio para aquele álbum ativo. O servidor valida a associação da foto e assina a prévia por até cinco minutos, limitada à validade do álbum. Sem prévia disponível, aplica-se a capa padrão do estúdio. Título, originais e demais mídias continuam protegidos pelo PIN e pelas regras de acesso/download.
- Após o desbloqueio, o cliente visualiza e baixa as fotos tratadas conforme as regras de acesso e pagamento.
- A rota antiga de loja (`/loja`) deve ser tratada como alias/redirecionamento para a descoberta unificada, sem manter duas experiências concorrentes.

## Embasamento teórico e científico

- **State pattern e máquina de estados fechada** (Fowler, *PoEAA*; Martin, *Clean Architecture*): reduz estados inválidos e elimina a ambiguidade entre publicar e entregar.
- **Complete mediation e least privilege** (Saltzer & Schroeder, 1975; OWASP API1): cada acesso a prévia, original e desbloqueio é verificado no servidor.
- **YAGNI** (Fowler/XP): um único status de ativação evita complexidade acidental de um segundo fluxo de entrega.
- **Money Value Object** (Fowler; ADR-0005): cota e excedente calculados em centavos inteiros.
- **Separation of Concerns** (Dijkstra/Parnas): a UI não calcula cota, excedente, preço ou autorização; delega aos casos de uso.

## Referência open-source e mercado

- Next.js App Router, Zod, Drizzle/PostgreSQL e Sharp já integram o projeto.
- URLs pré-assinadas da API S3 do bucket privado (ADR-0006) para originais.
- Referências visuais do Stitch: `loja_web_de_albuns_publicos_eventos`, `acesso_galeria_privada`, `galeria_web_de_selecao_upsell` e `gestao_de_galerias_upload_em_lote`.

## Consequências e trade-offs

- (+) Um único status de ativação simplifica permissões, métricas, painel administrativo e testes.
- (+) A busca pública concentra os eventos à venda; o cliente do álbum privado abre o link que recebeu.
- (+) A marca d'água obrigatória em todas as prévias públicas protege o acervo e reduz uso indevido.
- (−) É necessária migração dos estados legados `READY`/`DELIVERED` para `PUBLISHED`, incluindo dados e testes existentes.
- (−) O feedback pós-download deixa de poder depender de um estado "entregue"; o gatilho passa a ser o evento de download concluído (ADR-0010).
- (−) Quem perder o link de um álbum privado precisa pedi-lo ao estúdio. A capa derivada fica visível a quem tem o link.
- **Nota de implementação:** esta decisão é normativa. O código atual ainda pode usar `READY`/`DELIVERED`; qualquer evolução deve convergir para `PUBLISHED` e não criar novos estados de entrega.

## Atualização sobre edição e preço

O estúdio pode alterar metadados de álbuns publicados. A criação e a troca de PIN usam o formato alfanumérico descrito em RULES. O desbloqueio também aceita credenciais numéricas antigas, que não podem ser convertidas a partir do hash.

O desconto inteiro de 0 a 99% incide no preço unitário das fotos cobradas. A cota privada continua sendo medida em fotos. O pedido registra o preço no momento da compra, seguindo o padrão Money de Fowler. A migração 0004 atribui desconto zero aos álbuns existentes.

Até a migração dos estados, a ação administrativa **Publicar galeria** grava diretamente `DELIVERED`, valor legado que já habilita o checkout e a entrega. O link público seleciona o álbum em `/galeria?album=…`; o privado usa `/galeria/[id]`. O WhatsApp recebe apenas a mensagem com o link: o PIN é enviado separadamente para não expor a credencial na URL. Nome e telefone usados nessa mensagem ficam apenas no formulário administrativo (Privacy by Design, Cavoukian).
