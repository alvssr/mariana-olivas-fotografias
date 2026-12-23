# ADR-0009 — Propostas Comerciais Versionadas, Link Seguro e Integração com o CRM/Kanban

- **Status:** Aprovado
- **Data:** 2026-12-18
- **Substitui parcialmente:** ADR-0007 (fluxo de propostas)
- **Relacionados:** ADR-0004, ADR-0005, ADR-0006, ADR-0008

## Implementação atual

- O CRM compartilha `/proposta?codigo=<código>` e prepara mensagem para envio manual por WhatsApp, com link e PIN, além de oferecer cópia separada. O PIN nunca integra a URL da proposta. Não há envio de proposta por e-mail.
- A data de validade é editável. O CRM sugere 14 dias corridos a partir da preparação; o envio não reinicia a contagem. O admin pode reemitir o PIN sem trocar o código público ou a validade (ADR-0014).
- O CRM registra as respostas do cliente e atualiza o lead na mesma transação. A proposta é atualizada no mesmo registro; não há histórico de versões imutáveis nem registro da leitura no fluxo público atual. Os termos negociados e o contexto original do lead são tratados conforme o ADR-0023.

As seções a seguir preservam a decisão de arquitetura original, inclusive as evoluções ainda não implementadas.

## Contexto

A proposta comercial precisa ser enviada por canais diferentes (e-mail e WhatsApp), acessada pelo cliente sem login, protegida contra enumeração e ainda refletir cada rodada de negociação no Kanban. O modelo anterior expunha a proposta por identificador e não preservava o histórico de versões nem a auditoria das ações do cliente.

## Decisão

### 1. Início da análise e preparo do envio

- Ao iniciar a análise de um lead no Kanban, o card sai de `NEW` e entra em `IN_REVIEW`.
- A abertura da análise apresenta o **planejamento de orçamento**.
- O envio é preparado em dois formatos:
  - **e-mail** com o link único da proposta;
  - **cópia formatada para WhatsApp**, pronta para envio manual pela fotógrafa.
- O envio efetivo registra a transição para `PROPOSAL_SENT` e atualiza o card na mesma transação.

### 2. Link único e opaco

- A proposta é acessada em `/proposta/[token]`.
- `token` é opaco, aleatório e com entropia suficiente para impedir enumeração; nunca é o ID sequencial da proposta.
- O token não concede acesso sozinho: a página exige o PIN de segurança.
- O link e o PIN são enviados **separadamente** ao cliente.
- O token pode ser revogado e regenerado no painel administrativo.

### 3. PIN alfanumérico da proposta

- O PIN da proposta é **alfanumérico**, com 6 caracteres maiúsculos.
- O alfabeto exclui caracteres ambíguos `0/O` e `1/I`.
- O PIN é independente do PIN numérico de álbuns privados (ADR-0008).
- O PIN é armazenado apenas como hash forte, comparado em tempo constante e nunca aparece em URL, log ou payload de auditoria.
- Tentativas de acesso são limitadas por taxa para mitigar força bruta.

### 4. Expiração, revogação e regeneração

- A validade é de **7 dias corridos**.
- A contagem parte do envio ao cliente; uma proposta ainda não enviada usa a data de geração como referência.
- Após a expiração, a proposta não pode ser aceita, recusada ou contraproposta.
- O administrador pode **revogar** a proposta antes do prazo, invalidando token e PIN.
- O administrador pode **regenerar** o acesso, criando novo token, novo PIN e nova validade, sem apagar o histórico.
- Revogação e regeneração são registradas em auditoria.

### 5. Versionamento e negociação

- Cada proposta possui versões imutáveis: `v1`, `v2`, `v3`...
- Uma nova versão é criada sempre que a fotógrafa ajusta termos em negociação.
- Versões anteriores nunca são sobrescritas; o histórico completo permanece consultável no admin.
- Cada versão preserva, no mínimo: escopo, valores, condições de pagamento, validade, contexto do evento e mensagem comercial.
- O cliente sempre visualiza a versão vigente.

Ações do cliente:

| Ação | Efeito na proposta | Efeito no CRM/Kanban |
| --- | --- | --- |
| Visualizar | Registra `viewed_at` e status `VIEWED` | Card sinaliza leitura; não perde a etapa |
| Aprovar | Status `ACCEPTED`; permite gerar cobrança de sinal | Card vai para `WON` |
| Reprovar | Status `DECLINED`; motivo é opcional | Card vai para `LOST`; motivo fica auditado |
| Enviar contraproposta | Status `COUNTERPROPOSAL` (em negociação) | Card volta para `IN_REVIEW`; fotógrafa prepara nova versão |

- Toda resposta do cliente registra `responded_at`.
- A aprovação, a reprovação e a contraproposta atualizam o Kanban automaticamente.
- A atualização do card e o registro de auditoria ocorrem na mesma transação para evitar divergência de estado.
- A auditoria é append-only e não armazena token, PIN nem dados pessoais desnecessários.

### 6. Relação com o Kanban

- `NEW` → `IN_REVIEW`: início da análise e abertura do planejamento.
- `IN_REVIEW` → `PROPOSAL_SENT`: envio da proposta.
- `PROPOSAL_SENT` → `WON`: aprovação do cliente.
- `PROPOSAL_SENT` → `LOST`: reprovação do cliente.
- `PROPOSAL_SENT` → `IN_REVIEW`: contraproposta recebida.
- `viewed_at` e `responded_at` são exibidos no card como evidência de acompanhamento.

## Embasamento teórico e científico

- **Máquina de estados e State pattern** (Fowler, *PoEAA*; Martin, *Clean Architecture*): transições fechadas impedem saltos inválidos entre etapas.
- **Versionamento imutável** (Fowler, *Patterns of Enterprise Application Architecture*; princípios de auditabilidade): preserva o histórico de negociação e evita perda de contexto.
- **Complete mediation e negação por padrão** (Saltzer & Schroeder, 1975; OWASP API1): token e PIN são verificados no servidor em cada acesso.
- **Atomicidade e consistência** (Kleppmann, *Designing Data-Intensive Applications*): proposta, card e auditoria são atualizados de forma transacional.
- **Privacy by Design** (Cavoukian): link opaco, PIN separado, logs sanitizados e minimização de dados.

## Referência open-source e mercado

- Next.js App Router, Zod, `jose`, scrypt/Argon2id e PostgreSQL já integram o projeto.
- Padrões de links opacos e PIN de acesso inspirados em fluxos de proposta e compartilhamento seguro de documentos.
- Referência visual do Stitch: `proposta_comercial_exclusiva` e `crm_de_orcamentos_kanban`.

## Consequências e trade-offs

- (+) Rastreabilidade completa da negociação e do histórico de versões.
- (+) Link opaco + PIN separado reduz enumeração e vazamento por encaminhamento de mensagem.
- (+) Kanban reflete automaticamente a ação do cliente, reduzindo atualização manual.
- (−) Mais armazenamento e complexidade de UI para histórico de versões.
- (−) O envio em dois canais exige controle operacional para não juntar link e PIN na mesma mensagem.
- (−) A expiração de 7 dias pode exigir regeneração frequente; o admin precisa de fluxo claro de revogação/reenvio.
