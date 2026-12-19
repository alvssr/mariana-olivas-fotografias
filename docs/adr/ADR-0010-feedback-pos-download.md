# ADR-0010 — Feedback Pós-Download e Prova Social Moderada

- **Status:** Aprovado
- **Data:** 2026-12-18
- **Relacionados:** ADR-0006, ADR-0008, ADR-0009

## Contexto

A fotógrafa precisa coletar depoimentos reais de clientes após a entrega das fotos tratadas, sem transformar a área do cliente em um formulário permanente e sem publicar conteúdo sem curadoria. O feedback deve ser exclusivo de álbuns privados e não pode ser disparado por compras de álbuns públicos de eventos.

## Decisão

### 1. Elegibilidade e gatilho

- O feedback é exclusivo de **álbuns privados** (`GalleryType.PRIVATE`).
- Álbuns públicos de eventos **nunca** disparam feedback.
- O gatilho é o **download concluído das fotos tratadas** pelo cliente.
- Uma flag anti-duplicidade registra que o pedido de feedback já foi gerado para aquele álbum/pedido. Retentativas de download não criam novos links nem novas solicitações.
- O gatilho é idempotente: a mesma operação repetida não duplica convites nem registros.

### 2. Link único sem login

- O feedback é enviado por link único em `/feedback/[token]`.
- O token é opaco, aleatório e vinculado ao álbum/pedido elegível.
- Não exige login nem criação de conta.
- O link permite enviar **nota** e **depoimento**.
- O token é validado no servidor; não contém dados pessoais legíveis e não é registrado em logs.
- O acesso é limitado por taxa para mitigar abuso.

### 3. Moderação obrigatória

- Nenhum feedback é publicado automaticamente.
- Todo feedback entra com status de moderação pendente.
- A fotógrafa decide no painel administrativo:
  - exibir ou ocultar o depoimento;
  - selecionar uma foto do **próprio álbum** para acompanhar a prova social;
  - ajustar o nome de exibição do cliente.
- Apenas feedback aprovado aparece no site.
- A ocultação é reversível e registrada em auditoria.
- A foto escolhida deve pertencer ao mesmo álbum do feedback; não é permitido associar imagem de outro evento.

### 4. Privacidade e consentimento (LGPD)

- O envio do depoimento inclui consentimento para eventual exibição pública.
- O nome de exibição pode ser ajustado ou abreviado pela fotógrafa.
- E-mail, telefone e outros dados de contato não são exibidos publicamente.
- O titular pode solicitar remoção/anonimização do depoimento conforme a LGPD.
- Logs não armazenam token, conteúdo integral do depoimento nem dados pessoais sensíveis.

## Embasamento teórico e científico

- **Privacy by Design** (Cavoukian): finalidade específica, minimização e consentimento.
- **Human-in-the-loop / moderação editorial**: a curadoria humana evita publicação de conteúdo inadequado, sensível ou fora do contexto da marca.
- **Idempotência** (Kleppmann, *Designing Data-Intensive Applications*): a flag anti-duplicidade impede múltiplos convites para o mesmo evento de download.
- **Complete mediation** (Saltzer & Schroeder, 1975; OWASP API1): o token é validado no servidor e vinculado ao recurso correto.
- **Least privilege**: o link permite apenas enviar feedback do álbum elegível, sem acesso à galeria ou a outros dados.

## Referência open-source e mercado

- Next.js App Router, Zod e PostgreSQL já integram o projeto.
- Padrão de link opaco e moderação inspirado em fluxos de coleta de depoimentos e prova social com curadoria.
- Referências visuais do Stitch: `home_editorial`, `galeria_web_de_selecao_upsell`, `crm_de_orcamentos_kanban` e `gestao_de_galerias_upload_em_lote`.

## Consequências e trade-offs

- (+) Prova social autêntica, vinculada a um álbum real e a uma foto do mesmo evento.
- (+) Nada é publicado sem revisão, protegendo a marca e o cliente.
- (+) O gatilho pós-download evita pedir feedback antes de o cliente receber as fotos tratadas.
- (−) A moderação adiciona trabalho operacional à fotógrafa.
- (−) É necessário armazenar consentimento e manter fluxo de remoção/anonimização.
- (−) O vínculo com download exige que o evento de download seja confiável e idempotente.
- **Nota de implementação:** o código atual ainda não possui feedback pós-download nem moderação; esta decisão é normativa para a evolução do domínio, dos casos de uso e do painel administrativo.
