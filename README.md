# Mariana Olivas Fotografias

Aplicação full-stack para um estúdio de fotografia: da descoberta do portfólio e do orçamento à venda, entrega de fotos e acompanhamento financeiro. A mesma aplicação atende visitantes, clientes e a operação do estúdio.

## O produto

| Jornada | O que a aplicação entrega |
| --- | --- |
| **Vitrine editorial** | Portfólio por coleções em `/portfolio`, formulário de orçamento em `/orcamento` e propostas comerciais protegidas por PIN em `/proposta`. |
| **Álbum Exclusivo** | O estúdio compartilha o link dedicado `/galeria/[slug]` e envia o PIN separadamente. O cliente seleciona as fotos da cota contratada e pode comprar as extras. O álbum privado não aparece na busca pública. |
| **Loja e pagamentos** | `/galeria` reúne os eventos públicos pesquisáveis, com prévias marcadas e venda por foto. O checkout gera cobranças no Asaas; o webhook autenticado e idempotente confirma o pagamento e permite liberar os originais autorizados. |
| **CRM Kanban** | Acompanha o orçamento da análise ao fechamento, com horário previsto opcional no lead e preparação da proposta com escopo, prazos, valores e condições. Depois do ganho/agendamento, o card segue para edição, montagem e entrega do álbum. |
| **Painel administrativo** | Dashboard financeiro com extrato filtrável e exportação CSV; gestão de galerias com upload em lote; edição do portfólio, da vitrine e do perfil do estúdio. |

## Arquitetura e decisões

| Camada | Responsabilidade |
| --- | --- |
| [`src/domain/`](src/domain) | Entidades, políticas de acesso, transições de estado e dinheiro em centavos inteiros. |
| [`src/application/`](src/application) | Casos de uso e portas para persistência, pagamentos e armazenamento. |
| [`src/infrastructure/`](src/infrastructure) | Adaptadores Drizzle/PostgreSQL, Asaas, Redis e armazenamento S3 compatível. O Sharp processa as imagens e o composition root monta as dependências concretas. |
| [`src/app/`](src/app) e [`src/presentation/`](src/presentation) | Rotas, adaptadores HTTP e componentes. O [painel](src/presentation/components/admin) usa `auth/`, `shell/`, `crm/`, `financial/`, `content/` e `gallery/`, com imports diretos. |

- [ADR-0020 · Pós-fechamento e perfil](docs/adr/ADR-0020-pos-fechamento-e-perfil-do-estudio.md): transições do Kanban, vínculo com álbum, contato público do estúdio e invalidação de sessões na troca de senha.
- [ADR-0020 · Entrega segura de originais](docs/adr/ADR-0020-entrega-segura-de-originais.md): comprovante por pedido, revalidação do acesso e URLs assinadas de curta duração para arquivos privados.
- [ADR-0021 · Semântica financeira e marca d’água](docs/adr/ADR-0021-semantica-financeira-e-marca-dagua.md): disputa separada do status da cobrança e marca aplicada pelo Sharp às prévias JPEG, na grade e na ampliação.
- [ADR-0023 · Horário e termos da proposta](docs/adr/ADR-0023-horario-e-termos-da-proposta.md): preserva as preferências do lead no CRM e registra na proposta os termos negociados.

Consulte as [regras de negócio](docs/RULES.md), o [histórico de ADRs](docs/adr) e os [layouts de referência do Google Stitch](design/stitch).

### Evolução do banco

As [migrations SQL](drizzle/) são aplicadas em ordem numérica. Use `0000`–`0026` em banco vazio; em um banco existente, aplique apenas as migrations ainda não executadas.

| Migration | Mudança |
| --- | --- |
| [`0017`](drizzle/0017_order_status_override.sql) | Registro de ajuste manual do status do pedido. |
| [`0018`](drizzle/0018_order_purchase_details.sql) | Registro do desconto e da data de estorno. |
| [`0019`](drizzle/0019_album_cleanup_upload_deadlines.sql) | Prazos de upload e agendamento da limpeza de mídias. |
| [`0020`](drizzle/0020_crm_quote_album.sql) | Chave estrangeira do orçamento para o álbum. |
| [`0021`](drizzle/0021_studio_whatsapp.sql) | WhatsApp público do estúdio. |
| [`0022`](drizzle/0022_admin_password_rotation.sql) | Credencial administrativa e versão associada às sessões. |
| [`0023`](drizzle/0023_quote_event_time_and_proposal_terms.sql) | Horário opcional do lead, termos negociados e valor da hora extra. |
| [`0024`](drizzle/0024_transaction_gateway_net.sql) | Valor líquido retornado pelo Asaas para conciliação no painel. |
| [`0025`](drizzle/0025_order_buyer_phone.sql) | Telefone do comprador para atendimento e entrega por WhatsApp. |
| [`0026`](drizzle/0026_proposal_contracts.sql) | Cláusulas do contrato vinculadas à proposta aceita. |

## Stack e infraestrutura de baixo custo

| Tecnologia | Papel |
| --- | --- |
| **Next.js 16, React 19 e TypeScript estrito** | App Router, interface e endpoints HTTP na mesma aplicação. Zod valida entradas e variáveis de ambiente. |
| **Drizzle e PostgreSQL** | Repositórios e transações. PostgreSQL local para desenvolvimento ou Neon como opção gerenciada. |
| **Supabase Storage e Sharp** | Bucket privado via API compatível com S3; a aplicação autoriza o acesso e gera prévias com marca d’água. |
| **Redis e Asaas** | Limitação de tentativas de acesso e integração de cobranças e webhooks. |
| **Vitest e Playwright** | Testes unitários, de integração e segurança no Vitest; captura de vídeo no Chromium com Playwright. |

Uma aplicação Next.js, um banco gerenciado e armazenamento de objetos mantêm pequena a infraestrutura do estúdio. O custo depende do uso e dos planos contratados.

**Armazenamento atual:** Supabase Storage. A migração para o **Cloudflare R2** está planejada para quando o volume de mídias e downloads justificar a mudança para reduzir custos. O mesmo adaptador S3 atende aos dois provedores; a migração exige copiar e verificar os objetos, mantendo suas chaves, antes de trocar o endpoint e as credenciais. Veja o [ADR-0006](docs/adr/ADR-0006.md).

## Rodar localmente

**Pré-requisitos:** Node.js 24 com npm, PostgreSQL com o cliente `psql`, Redis, um bucket privado de desenvolvimento no Supabase Storage e o sandbox do Asaas para checkout.

```sh
git clone https://github.com/alvssr/mariana-olivas-fotografias.git
cd mariana-olivas-fotografias
npm ci
cp .env.example .env
```

No PowerShell, copie com `Copy-Item .env.example .env`. Preencha o arquivo seguindo o [exemplo](.env.example) e o [schema de ambiente](src/infrastructure/config/env.ts). Use um banco de desenvolvimento, credenciais de sandbox e um `JWT_SECRET` próprio para o ambiente. Não versione o `.env`.

Para o Supabase Storage, use o endpoint S3 em `S3_ENDPOINT`, a região do projeto em `S3_REGION` e `S3_FORCE_PATH_STYLE=true`. Apesar do prefixo histórico `R2_`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` e `R2_BUCKET` recebem as credenciais **S3** e o nome do bucket do Supabase. `R2_ACCOUNT_ID` só é obrigatório se `S3_ENDPOINT` não estiver configurado.

### Banco, dados fictícios e servidor

Com `DATABASE_URL` apontando para um banco **vazio de desenvolvimento**, aplique as migrations e, opcionalmente, carregue o seed:

```sh
DATABASE_URL="$(node --env-file=.env -p 'process.env.DATABASE_URL || ""')" || exit 1
[ -n "$DATABASE_URL" ] || exit 1
export DATABASE_URL
for migration in drizzle/*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$migration" || exit 1
done
npm run seed
npm run dev
```

No PowerShell:

```powershell
$env:DATABASE_URL = node --env-file=.env -p "process.env.DATABASE_URL || ''"
if ($LASTEXITCODE -ne 0 -or -not $env:DATABASE_URL) { throw "Configure DATABASE_URL no .env" }
foreach ($migration in (Get-ChildItem drizzle/*.sql | Sort-Object Name)) {
  psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f $migration.FullName
  if ($LASTEXITCODE -ne 0) { throw "Falha ao aplicar $($migration.Name)" }
}
npm run seed
npm run dev
```

Abra [localhost:3000](http://localhost:3000). O [seed](src/infrastructure/db/seed.ts) inclui o álbum `/galeria/demo-private` com PIN fictício `246810` e pedidos de demonstração. Ele grava referências de mídia; para demonstrar imagens e downloads, use o painel para carregar fotos autorizadas para a demo no bucket de desenvolvimento.

### Login administrativo

Defina `ADMIN_EMAIL` e `ADMIN_PASSWORD_HASH` no ambiente local. No PowerShell, gere o hash scrypt sem exibir a senha digitada:

```powershell
$adminPassword = Read-Host -AsSecureString 'Senha administrativa de desenvolvimento'
$env:MARIANA_HASH_INPUT = [System.Net.NetworkCredential]::new('', $adminPassword).Password
try {
  npx tsx -e "import { ADMIN_PASSWORD_COST, ScryptHasher } from './src/infrastructure/security/scrypt-hasher'; new ScryptHasher(ADMIN_PASSWORD_COST).hash(process.env.MARIANA_HASH_INPUT!).then(console.log)"
} finally {
  Remove-Item Env:MARIANA_HASH_INPUT
  $adminPassword.Dispose()
}
```

No `.env` do Next.js, escape cada `$` do hash como `\$` para evitar expansão de variáveis. Acesse `/admin/login` com as credenciais locais.

## Testes e build

```sh
npm run typecheck   # TypeScript sem emissão
npm run lint        # ESLint
npm run test:run    # Vitest em execução única
npm run build       # Build de produção do Next.js
```

Para rodar só os testes da interface administrativa: `npm run test:run -- tests/unit/presentation/admin`. A suíte usa fakes para fluxos HTTP; testes específicos de persistência podem exigir PostgreSQL de teste.

## Gravar a demonstração

Com `npm run dev` ativo na porta `3000`, execute em outro terminal:

```sh
npx playwright install chromium
npm run demo:record
```

Sugestão de roteiro: **vitrine → Álbum Exclusivo → CRM pós-fechamento → extrato financeiro**. Navegue na janela aberta pelo Playwright e pressione **Enter no terminal** para finalizar. O caminho do vídeo `.webm` é exibido ao final; `tmp/demo/` é ignorado pelo Git.

Use banco, contatos, pagamentos e imagens de demonstração. Antes de compartilhar o vídeo, confira se não aparecem credenciais, links privados ativos, comprovantes ou dados de clientes.

Os contratos HTTP estão em [`src/application/dtos/`](src/application/dtos/) e as rotas em [`src/app/api/`](src/app/api/).
