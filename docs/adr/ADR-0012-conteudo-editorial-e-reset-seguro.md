# ADR-0012 — Conteúdo Editorial da Vitrine e Reset Seguro do Banco

- **Status:** Aprovado
- **Data:** 2026-12-19
- **Relacionados:** ADR-0001, ADR-0002, ADR-0011

## Contexto

A fotógrafa precisa ajustar o bloco Hero (imagem, localização, título, descrição curta e rótulos dos CTAs) e a seção Sobre (foto e descrição) da página inicial sem depender de alterações de código. Ao mesmo tempo, o ambiente de desenvolvimento necessita de um comando reproduzível para limpar dados de negócio e conteúdo entre ciclos de teste, sem apagar schema ou migrations e sem risco de execução acidental contra produção.

## Decisão

### 1. Conteúdo editorial em registro único (`site_content`)

- Nova tabela `site_content` (singleton `id = 'site'`) criada pela migration `drizzle/0009_site_content.sql`.
- A entidade de domínio `SiteContent` normaliza limites e textos; campos vazios representam "usar o fallback padrão".
- A camada de aplicação define `DEFAULT_SITE_CONTENT` com os valores atuais da vitrine e resolve campo a campo (`resolveSiteContent`), garantindo que a home nunca fique vazia antes da primeira edição.
- Casos de uso: `GetPublicSiteContentUseCase` (`GET /api/site-content`), `GetAdminSiteContentUseCase` e `UpdateSiteContentUseCase` (`GET`/`PATCH /api/admin/site-content`, protegidos por autenticação administrativa).
- O painel administrativo ganha `/admin/conteudo` (`SiteContentManager`), com upload de imagens ou colagem de URL. O upload usa os escopos `hero` e `about`, gravados sob o prefixo público `site/uploads/` no bucket privado; a entrega ocorre pelo `/api/media/[...key]`, com allowlist restrita a prefixos públicos (`portfolio/`, `testimonials/`, `site/`).
- Hero e Sobre aceitam um arquivo por solicitação. O cliente envia o arquivo por PUT ao endereço assinado pelo mesmo `StoragePort` usado nos álbuns. A criação do ticket usa a sessão administrativa e dispensa Redis. O Redis é exigido ao acessar o limitador de tentativas, que falha quando a configuração está ausente (dependências explícitas e *fail-safe defaults*, Saltzer & Schroeder).
- Após confirmação, o upload envia um PATCH com apenas o campo da imagem. O upsert altera somente os campos recebidos e retorna a linha gravada, preservando edições concorrentes de outros campos (*Designing Data-Intensive Applications*, Kleppmann).
- A home lê o conteúdo dinamicamente, com `Suspense` e fallback em caso de indisponibilidade do banco. O PATCH invalida a página inicial. Cada upload gera um caminho exclusivo que o navegador carrega diretamente, seguindo o redirecionamento para o storage. URLs externas fora dos `remotePatterns` também são exibidas sem otimização do Next.

### 2. Reset seguro do banco (`npm run db:reset`)

- O script exige `RESET_DISPOSABLE_DATABASE_URL`, dedicada a um banco local ou de testes descartável, e a confirmação `npm run db:reset -- --yes`. A URL nunca é impressa.
- A operação bloqueia ambientes ou URLs que indiquem produção mesmo quando a variável dedicada está definida.
- O comando usa `TRUNCATE TABLE ONLY ... RESTART IDENTITY RESTRICT` sobre uma lista explícita de tabelas no schema `public`. Uma dependência externa à lista faz a operação falhar.

## Embasamento teórico e científico

- **Clean Architecture / Separation of Concerns** (Martin, 2017; Parnas, 1972): domínio puro, casos de uso orquestrando portas e infraestrutura Drizzle/Postgres implementando os repositórios.
- **Privacy by Design** (Cavoukian) e **Complete Mediation** (Saltzer & Schroeder, 1975; OWASP API1): conteúdo administrativo protegido por autenticação; uploads e mídia pública restritos por allowlist de prefixos, sem expor originais privados.
- **Fail-safe defaults** (Saltzer & Schroeder, 1975): reset exige confirmação explícita e trata URL inválida ou ambiente de produção como bloqueio por padrão.
- **Idempotência e integridade transacional** (Kleppmann, *Designing Data-Intensive Applications*): upsert no singleton e `TRUNCATE` único com `RESTRICT` para manter consistência referencial.

## Referência open-source e mercado

- Drizzle ORM (`pgTable`, `onConflictDoUpdate`), PostgreSQL `TRUNCATE ... RESTART IDENTITY RESTRICT`, Zod e Next.js App Router já adotados no projeto.
- Padrão editorial de conteúdo singleton com fallback é comum em CMSs headless e painéis de estúdios fotográficos; o comando de reset segue o princípio de scripts destrutivos protegidos por flag explícita e checagem de ambiente.

## Consequências e trade-offs

- (+) A fotógrafa atualiza Hero e Sobre sem deploy; a home mantém os textos atuais como fallback.
- (+) O reset é reproduzível e seguro contra execução acidental em produção.
- (−) A home passa a consultar o banco a cada requisição (aceitável para o volume single-tenant e necessário para refletir edições imediatamente).
- (−) Imagens externas fora dos `remotePatterns` não recebem otimização automática do Next.
- (−) Novas tabelas de negócio devem ser adicionadas manualmente à lista `BUSINESS_TABLES` do script de reset.

## Dados públicos do estúdio

A migração `0012_site_content_studio_footer.sql` estende o singleton com nome, localização, e-mail e usuário do Instagram. Campos vazios continuam usando os valores padrão da vitrine, inclusive em registros criados antes da migração. A validação de entrada reutiliza Zod e o Instagram é armazenado sem o prefixo `@`.

O card salva por meio do PATCH existente. O upsert do Drizzle atualiza somente as colunas enviadas, preservando alterações independentes feitas por outras sessões administrativas. A separação entre validação, persistência e apresentação segue a regra de dependência de *Clean Architecture* (Martin, 2017). A validação de formato por lista de caracteres segue o princípio de validação positiva do OWASP *Input Validation Cheat Sheet*. A vitrine lê os dados por requisição e compartilha essa leitura entre os componentes públicos.
