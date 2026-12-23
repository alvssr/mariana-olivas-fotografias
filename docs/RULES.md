# Regras de Negócio e Sistema — Mariana Olivas Fotografias

- **Versão:** 2026-12-18
- **Caráter:** normativo
- **Fontes:** ADR-0001 a ADR-0010, `AGENTS.md` e `docs/DESIGN_SYSTEM_STITCH.md`
- **Conflito:** em caso de divergência, prevalece o ADR específico. Decisões recentes: ADR-0008 (álbuns), ADR-0009 (propostas/CRM) e ADR-0010 (feedback).

> Este documento consolida as regras aprovadas de negócio, privacidade e experiência. Ele descreve o comportamento-alvo normativo; partes ainda não implementadas no código devem convergir para estas regras sem criar fluxos paralelos.

## 1. Álbuns

### 1.1 Ciclo de vida e ativação

| Status | Regra |
| --- | --- |
| `DRAFT` | Rascunho interno; não visível ao cliente. |
| `PROCESSING` | Upload/processamento interno; não visível ao cliente. |
| `PUBLISHED` | **Único status de ativação.** Álbum ativo e visível conforme a privacidade do tipo. |
| `ARCHIVED` | Fora da vitrine e de novos checkouts; histórico preservado. |
| `EXPIRED` | Prazo encerrado; vitrine e novos checkouts bloqueados até o arquivamento. |

- `PUBLISHED` unifica "publicar" e "entregar": não existe segundo estado de entrega.
- Em álbum público, `PUBLISHED` significa listado na descoberta unificada.
- Em álbum privado, `PUBLISHED` significa disponível para desbloqueio por PIN, sem exposição pública do conteúdo.
- `READY` e `DELIVERED` são estados legados e devem ser tratados como `PUBLISHED` durante a migração; não podem originar novos fluxos de negócio.
- O arquivamento manual confirma os pedidos vinculados e preserva seus snapshots financeiros. Álbuns vencidos são arquivados pela rotina de limpeza.
- Compras confirmadas mantêm a entrega autorizada por sete dias a partir do fechamento do álbum ou do pagamento, o que ocorrer por último. A limpeza preserva essas mídias e as de pedidos em aberto (ADR-0019).

### 1.2 Álbuns públicos de eventos

- Tipo `PUBLIC_EVENT`.
- **Não possuem cota de fotos inclusas** em pacote.
- A venda é por **valor unitário por foto**.
- Todas as imagens públicas e todas as prévias ampliadas no lightbox exibem **marca d'água**.
- O original sem marca d'água só é acessível após compra confirmada da foto, por URL assinada de curta duração.
- O direito de download pertence ao pedido pago que contém a foto; pedidos públicos distintos podem comprar a mesma foto.
- Pedido estornado ou não pago não autoriza download.

### 1.3 Álbuns privados — Variante B (cota + excedente)

- Tipo `PRIVATE`.
- O cliente recebe uma **cota contratada** de fotos inclusas.
- A seleção é livre: o cliente pode selecionar além da cota.
- Ao exceder a cota, o sistema calcula automaticamente o valor das fotos extras pelo **valor unitário de excedente** e gera checkout.
- O limite da cota não bloqueia a seleção nem a conclusão do pedido; apenas define o que é incluso e o que é cobrado como excedente.
- Fotos inclusas já consumidas permanecem consumidas entre seleções.
- Cota, excedente e totais são calculados em **centavos inteiros** (`Money`), nunca em ponto flutuante.
- O checkout e o download privados exigem PIN válido e obedecem à política de acesso do ADR-0006/ADR-0007.

O desconto do álbum (0 a 99%, inteiro) incide em cada foto cobrada, após a cota inclusa. O preço unitário é arredondado ao centavo, com mínimo de um centavo para fotos à venda. Pedidos já emitidos conservam os valores registrados (Fowler, *Patterns of Enterprise Application Architecture*, Money).

### 1.4 PIN de álbum privado

- Novos PINs aceitam letras ASCII e dígitos, com pelo menos 6 caracteres. Sequências numéricas e valores compostos de um único caractere repetido são rejeitados.
- PINs numéricos legados continuam válidos para acesso. Na edição, deixar o campo vazio preserva o hash.
- Armazenamento apenas como hash forte; comparação em tempo constante; nunca em logs, URLs ou respostas.
- Tentativas são limitadas por taxa compartilhada por galeria.
- O PIN de álbum privado é independente do PIN alfanumérico de propostas (ADR-0009).

### 1.5 Descoberta unificada de álbuns

- A página `/galeria` concentra a descoberta de **álbuns públicos**.
- A página possui barra de pesquisa por **nome do evento**.
- Álbuns públicos aparecem com títulos claros de evento e são acessados diretamente.
- Álbuns privados são acessados exclusivamente pelo link dedicado `/galeria/[id]` e pelo PIN enviado separadamente pelo estúdio. Antes do PIN, a tela pode mostrar apenas a capa derivada do álbum do link, sem título nem outros dados da galeria.
- Após o desbloqueio, o cliente visualiza e baixa as fotos tratadas conforme as regras de acesso e pagamento.
- A antiga página de loja (`/loja`) não deve manter uma experiência concorrente; deve ser alias/redirecionamento para a descoberta unificada.
- A listagem não deve vazar prévias, títulos sensíveis ou existência de conteúdo privado sem o PIN.

## 2. Propostas comerciais e CRM/Kanban

> **Implementação atual:** consulte o [ADR-0009](adr/ADR-0009-propostas-versionadas-crm.md#implementação-atual) para as diferenças entre o CRM em uso e a evolução planejada abaixo. O [ADR-0023](adr/ADR-0023-horario-e-termos-da-proposta.md) descreve os dados do lead e os termos negociados.

### 2.1 Início da análise e preparo do envio

- Iniciar a análise de um lead no Kanban move o card de `NEW` para `IN_REVIEW`.
- A análise abre o **planejamento de orçamento**.
- O envio é preparado em:
  - e-mail com o link único da proposta;
  - cópia formatada para WhatsApp, pronta para envio manual.
- O envio efetivo move o card para `PROPOSAL_SENT`.

### 2.2 Acesso seguro

- A proposta é acessada em `/proposta/[token]`.
- O `token` é opaco, aleatório e não sequencial; não permite enumeração.
- O token sozinho não exibe a proposta: é obrigatório validar o **PIN alfanumérico**.
- Link e PIN são enviados **separadamente** ao cliente.
- O PIN tem 6 caracteres maiúsculos alfanuméricos, excluindo confusos `0/O` e `1/I`.
- O PIN é armazenado apenas como hash forte, comparado em tempo constante e nunca registrado em URL, log ou auditoria.
- Tentativas de acesso são limitadas por taxa.
- A proposta não expõe dados pessoais desnecessários; apenas termos comerciais e contexto do evento.

### 2.3 Expiração, revogação e regeneração

- Validade de **7 dias corridos**.
- A contagem parte do envio; proposta ainda não enviada usa a geração como referência.
- Após expirar, não aceita aprovação, reprovação ou contraproposta.
- O admin pode **revogar** a proposta antes do prazo, invalidando token e PIN.
- O admin pode **regenerar** o acesso com novo token, novo PIN e nova validade, preservando o histórico.
- Revogação e regeneração são auditadas.

### 2.4 Versionamento e negociação

- Toda proposta tem versões imutáveis: `v1`, `v2`, `v3`...
- Cada ajuste da fotógrafa em negociação gera uma **nova versão**; versões anteriores nunca são sobrescritas.
- Cada versão preserva escopo, valores, condições de pagamento, validade, contexto do evento e mensagem comercial.
- O cliente sempre visualiza a versão vigente.
- Ações do cliente:
  - **Aprovar:** status `ACCEPTED`, card `WON` e possibilidade de gerar cobrança de sinal.
  - **Reprovar:** status `DECLINED`, card `LOST`; motivo é opcional e auditado.
  - **Enviar contraproposta:** status `COUNTERPROPOSAL` (em negociação), card retorna a `IN_REVIEW`; a fotógrafa responde com nova versão.
- O aceite continua sujeito à validade e à máquina de estados da proposta.
- Valores monetários permanecem em centavos inteiros.

### 2.5 Auditoria e sincronização com o Kanban

- Toda visualização registra `viewed_at`.
- Toda resposta do cliente registra `responded_at`.
- Ações do cliente atualizam automaticamente o card no Kanban.
- Atualização do card e auditoria ocorrem na mesma transação para evitar estado divergente.
- A auditoria é append-only e sanitizada: sem token, PIN, senha ou payload pessoal sensível.

## 3. Feedback pós-download e prova social

### 3.1 Elegibilidade

- Exclusivo de **álbuns privados**.
- Álbuns públicos de eventos **não** geram feedback.
- O gatilho é o **download concluído das fotos tratadas** pelo cliente.
- Uma flag anti-duplicidade garante que retentativas de download não gerem novos convites nem registros duplicados.
- O gatilho e o envio devem ser idempotentes.

### 3.2 Link e envio

- Link único em `/feedback/[token]`.
- Token opaco, aleatório, vinculado ao álbum/pedido elegível e validado no servidor.
- Não exige login nem cadastro.
- Permite enviar **nota** e **depoimento**.
- O token não contém dados pessoais legíveis e não é registrado em logs.
- O acesso é limitado por taxa.

### 3.3 Moderação obrigatória

- Nenhum feedback é publicado automaticamente.
- Todo feedback nasce pendente de moderação.
- No painel administrativo, a fotógrafa pode:
  - exibir ou ocultar o depoimento;
  - selecionar uma foto do **próprio álbum** para acompanhar a prova social;
  - ajustar o nome de exibição do cliente.
- Somente feedback aprovado aparece no site.
- A foto associada deve pertencer ao mesmo álbum do feedback.
- A ocultação é reversível e auditada.

### 3.4 Privacidade e LGPD

- O envio do depoimento registra consentimento para eventual exibição pública.
- O nome de exibição pode ser ajustado ou abreviado pela fotógrafa.
- E-mail, telefone e demais contatos não são exibidos publicamente.
- O titular pode solicitar remoção/anonimização do depoimento.
- Logs são sanitizados e não armazenam token, conteúdo integral do depoimento ou dados pessoais sensíveis.

## 4. Fidelidade visual e design system

- A interface deve seguir rigorosamente os protótipos aprovados no **Google Stitch** em `design/stitch/`.
- Paleta obrigatória: verde floresta `#1B3B2B`, hover `#12291E`, prata `#9EA7AD`, borda `#D8DEE2`, destaque suave `#E8EFEA`, fundo `#F8F9F8`, superfície `#FFFFFF`, texto `#181C1A` e texto secundário `#5C6661`.
- Tipografia: títulos em `Cormorant Garamond`; UI, tabelas e dados em `Plus Jakarta Sans`; valores monetários com `tabular-nums`.
- Espaçamentos, grids, raios, bordas de `1px`, estados selecionados e hierarquia seguem `docs/DESIGN_SYSTEM_STITCH.md`.
- É proibido substituir layout aprovado por template genérico.
- Novas superfícies (descoberta unificada, proposta por token/PIN, feedback e moderação) devem reutilizar os mesmos tokens e componentes, preservando a linguagem editorial.
- A UI não contém regra de negócio: cálculo de cota/excedente, validação de PIN, versionamento, status, moderação e autorização ficam em casos de uso/servidor.
- Responsividade real em desktop, tablet e mobile; alvos de toque mínimos de `44x44px`.
- Todas as prévias públicas e lightbox exibem marca d'água; o original sem marca d'água nunca aparece em tela pública.

## 5. Invariantes técnicos, segurança e LGPD

- Clean Architecture: `domain` puro; `application` depende de `domain`; `infrastructure` implementa ports; `presentation` adapta UI/HTTP.
- Valores monetários sempre em centavos inteiros (`Money`); proibido `float` para dinheiro.
- Toda rota valida DTO com Zod e delega a casos de uso.
- Autorização por recurso em toda requisição; prevenção de IDOR/OWASP API1.
- Originais em bucket privado; acesso apenas por URL assinada de curta duração após autorização.
- PINs, senhas e tokens são armazenados como hash forte ou token opaco hasheado; nunca em texto plano.
- Logs sem tokens, PINs, URLs assinadas, payloads sensíveis ou CPF.
- Minimização de dados (LGPD Art. 6º, III), consentimento e mecanismos de exclusão/anonimização.
- Webhooks de pagamento autenticados e idempotentes.
- Toda decisão estrutural nova exige ADR em `docs/adr/`.

## 6. Rastreabilidade das decisões

| Tema | ADR |
| --- | --- |
| Clean Architecture | ADR-0001 |
| Stack e design system | ADR-0002 |
| Testes | ADR-0003 |
| Ambiente e contratos | ADR-0004 |
| Persistência e dinheiro | ADR-0005 |
| Segurança de mídia/LGPD | ADR-0006 |
| Rotas HTTP e autorização | ADR-0007 |
| Semântica de álbuns e descoberta unificada | ADR-0008 |
| Propostas versionadas, link/PIN e CRM | ADR-0009 |
| Feedback pós-download e prova social | ADR-0010 |
