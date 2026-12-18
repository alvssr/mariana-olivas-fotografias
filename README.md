# Mariana Olivas Fotografias

## Resumo executivo

Aplicação web para o estúdio Mariana Olivas Fotografias e seus clientes. Inclui portfólio, pedidos de orçamento, propostas com sinal, área do cliente para álbuns privados, loja de fotos de eventos públicos e painel administrativo. A descoberta unificada de álbuns em `/galeria` está prevista no ADR-0008 e ainda pendente de implementação.

## Principais funcionalidades

### Implementadas

- Cadastro de pedidos de orçamento com consentimento de privacidade, validação de e-mail/telefone e atualização de status.
- Criação, envio e aceite de propostas por identificador (`/proposta/[id]`), com geração de cobrança do sinal.
- Acesso a álbuns privados com PIN exclusivamente numérico e limitação de tentativas.
- Álbuns privados no modelo cota + excedente: seleção livre além da cota, cálculo automático da diferença e checkout idempotente.
- Álbuns públicos de eventos com venda por valor unitário por foto; todas as imagens públicas e prévias ampliadas (lightbox) exibem marca d’água.
- Upload em lote, geração de prévias com marca d’água e emissão de links temporários para originais.
- Integração com webhooks de pagamento Asaas, verificação de autenticidade e processamento idempotente.
- Dashboard financeiro em JSON ou CSV, com evolução da receita líquida dos últimos 6 meses, extrato filtrável por status, método e origem e exportação CSV da consulta filtrada; anonimização de dados de clientes.
- Autorização JWT para operações administrativas.

### Planejadas / pendentes (decisões normativas)

- **Propostas por link opaco e versionamento (ADR-0009):** acesso por `/proposta/[token]` com token opaco, PIN alfanumérico separado, validade de 7 dias, revogação/regeneração, versionamento (`v1`, `v2`...) e auditoria de visualização/resposta integrada ao Kanban. O código atual ainda expõe a proposta por ID e não implementa esses fluxos.
- **Descoberta unificada de álbuns (ADR-0008):** página única `/galeria` com busca por nome do evento, listando álbuns públicos e privados (estes com desbloqueio por modal de PIN) e tornando `/loja` alias/redirecionamento. Hoje `/galeria` atende apenas a área da galeria privada e `/loja` mantém a loja pública.
- **Feedback pós-download e prova social (ADR-0010):** gatilho exclusivo de álbum privado após download, link único sem login em `/feedback/[token]` e moderação obrigatória no painel administrativo. Ainda não implementado.

As regras normativas de álbuns, propostas/CRM, feedback, privacidade e fidelidade visual estão consolidadas em [`docs/RULES.md`](docs/RULES.md). Itens aprovados ainda não implementados estão marcados como pendentes; em caso de dúvida, o ADR específico prevalece.

## Stack tecnológica

| Tecnologia | Papel neste projeto |
| --- | --- |
| Next.js 16 e React 19 | App Router, interface e endpoints HTTP. |
| TypeScript 5 | Tipagem estática; o `tsconfig.json` habilita `strict`. |
| Zod 4 | Validação de DTOs e variáveis de ambiente. |
| Drizzle ORM e PostgreSQL (`pg`) | Persistência, repositórios e transações; o schema inicial está em `drizzle/0000_init.sql`. |
| ioredis | Rate limiting distribuído das tentativas de PIN. |
| AWS SDK para S3 e Cloudflare R2 | Armazenamento de arquivos e criação de URLs temporárias para upload/download. |
| Sharp | Processamento de imagens e marca d’água. |
| Asaas | Criação de cobranças e integração de webhooks de pagamento. |
| `jose` e `scrypt` (Node.js) | Sessões JWT, hash de PINs e da senha administrativa. |
| Tailwind CSS 4 | Estilos da página inicial e pipeline CSS do Next/Turbopack. |
| Vitest, ESLint e TypeScript | Testes, lint e verificação de tipos. |

## Arquitetura e decisões técnicas

O código separa regras do domínio, casos de uso, integrações e adaptação HTTP:

```text
src/
├── app/
│   └── api/                 # Route Handlers do Next.js
├── domain/                  # Entidades, value objects, políticas e cálculos
├── application/
│   ├── dtos/                # Contratos validados
│   ├── ports/               # Interfaces para persistência e serviços externos
│   └── use-cases/           # Fluxos de negócio por contexto
├── infrastructure/
│   ├── composition/         # Composition root e container de dependências
│   ├── config/              # Schema de ambiente
│   ├── db/                  # Drizzle, repositórios, migração e seed
│   ├── payments/            # Asaas e webhooks
│   ├── security/            # Autorização, hash, rate limiter e logger
│   └── storage/             # R2 e processamento de imagens
└── presentation/           # Componentes de interface e adaptadores HTTP
```

`tests/` contém testes unitários, de integração HTTP e cenários de segurança, com fakes em memória para os fluxos que não dependem de serviços externos. As dependências concretas são montadas em `infrastructure/composition`; os casos de uso recebem portas da camada de aplicação. Valores monetários são persistidos em centavos inteiros. As decisões registradas estão em [`docs/adr/`](docs/adr/).

Decisões de negócio recentes:

- [ADR-0008 — Semântica de álbuns, publicação e descoberta unificada](docs/adr/ADR-0008-semantica-de-albuns.md): status único `PUBLISHED`, álbuns públicos por foto com marca d’água, álbuns privados com cota + excedente e PIN numérico.
- [ADR-0009 — Propostas versionadas, link seguro e CRM/Kanban](docs/adr/ADR-0009-propostas-versionadas-crm.md): `/proposta/[token]`, PIN alfanumérico separado, 7 dias, versionamento e auditoria.
- [ADR-0010 — Feedback pós-download e prova social](docs/adr/ADR-0010-feedback-pos-download.md): gatilho exclusivo em álbum privado após download, link sem login e moderação obrigatória.

`design/stitch/` mantém os [layouts de referência](design/stitch). Os componentes seguem o [sistema de design](docs/DESIGN_SYSTEM_STITCH.md) e a fidelidade visual obrigatória aos protótipos aprovados.

## Como executar localmente

### Requisitos

- Node.js 24 e npm.
- PostgreSQL para persistência e Redis para limitação de tentativas.
- Credenciais de desenvolvimento para um bucket privado R2 e para o sandbox do Asaas, caso vá exercitar as operações que usam esses serviços.

### Instalação e configuração

```sh
git clone https://github.com/alvssr/mariana-olivas-fotografias.git
cd mariana-olivas-fotografias
npm ci
cp .env.example .env
```

No PowerShell, copie o arquivo com `Copy-Item .env.example .env`. Preencha `.env` conforme o [schema de ambiente](src/infrastructure/config/env.ts), usando dados fictícios e credenciais de sandbox. Mantenha o arquivo fora do Git.

### Banco, seed e servidor

Com PostgreSQL disponível, confirme que `DATABASE_URL` aponta para o banco de desenvolvimento e aplique as migrações em ordem:

```sh
DATABASE_URL="$(node --env-file=.env -p 'process.env.DATABASE_URL')"
export DATABASE_URL
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0000_init.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0001_public_download_token.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0002_gallery_original_access.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0003_public_photo_rights_by_order.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0004_album_discount.sql
```

No PowerShell:

```powershell
$env:DATABASE_URL = node --env-file=.env -p "process.env.DATABASE_URL"
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0000_init.sql
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0001_public_download_token.sql
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0002_gallery_original_access.sql
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0003_public_photo_rights_by_order.sql
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0004_album_discount.sql
```

Execute `npm run seed` se quiser carregar os dados de demonstração. O [seed](src/infrastructure/db/seed.ts) preserva registros existentes e grava referências de mídia. Adicione os arquivos ao R2 para exercitar a entrega dos originais. Inicie o servidor com `npm run dev` e abra `http://localhost:3000`.

| Dado de demonstração | Valor |
| --- | --- |
| Galeria privada | `demo-private` |
| PIN exclusivo de desenvolvimento | `246810` |
| Foto com pedido pago | `demo-1-photo` • `demo-1-order` |
| Foto com pagamento pendente | `demo-2-photo` • `demo-2-order` |

### Testar o acesso à galeria

Com o servidor em execução, abra outro terminal PowerShell e faça uma requisição à galeria de demonstração.

```powershell
$body = @{ galleryId = "demo-private"; pin = "246810" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/galleries/unlock" -ContentType "application/json" -Body $body
```

Uma resposta com `unlocked: true` confirma o PIN. O checkout e o download privado também exigem o PIN no corpo de cada requisição. Após cinco tentativas incorretas em cinco minutos, a API responde com HTTP 429 e informa o tempo de espera em `Retry-After`.

### Verificações

Os testes usam implementações em memória e podem ser executados sem credenciais de produção.

```sh
npm run typecheck
npm run lint
npm run test:run
```

Use `npm test` para executar o Vitest em modo de observação.

## Referência da API

Envie JSON nas requisições POST e PATCH. Use parâmetros de consulta nas requisições GET. Os [DTOs Zod](src/application/dtos) definem os campos e as respostas. Valores monetários são inteiros em centavos.

| Método | Rota | Operação |
| --- | --- | --- |
| `POST` | `/api/quotes` | Criar pedido de orçamento. |
| `GET` | `/api/portfolio` | Listar itens do portfólio. |
| `GET` | `/api/admin/quotes` | Listar pedidos de orçamento (admin). |
| `PATCH` | `/api/admin/quotes/status` | Atualizar status de orçamento (admin). |
| `POST` | `/api/admin/proposals` | Criar proposta (admin). |
| `GET` | `/api/proposals/[id]` | Consultar uma proposta. |
| `POST` | `/api/proposals/accept` | Aceitar proposta e criar cobrança do sinal. |
| `POST` | `/api/galleries/unlock` | Validar PIN de galeria. |
| `GET` | `/api/galleries/details` | Consultar detalhes e prévias de uma galeria. |
| `POST` | `/api/galleries/checkout` | Finalizar seleção e calcular fotos extras. |
| `POST` | `/api/galleries/download` | Solicitar link temporário para originais autorizados. |
| `GET` | `/api/store/photos` | Listar fotos de uma galeria pública. |
| `GET` | `/api/store/galleries` | Listar álbuns públicos. |
| `POST` | `/api/store/purchase` | Comprar fotos de evento público. |
| `POST` | `/api/webhooks/payments` | Processar webhook Asaas autenticado. |
| `POST` | `/api/admin/login` | Iniciar sessão administrativa. |
| `POST` | `/api/admin/logout` | Apagar o cookie da sessão administrativa. |
| `GET` | `/api/admin/dashboard` | Consultar dashboard (evolução mensal e extrato filtrável por `status`, `method` e `origin`) ou exportar CSV da consulta filtrada (admin). |
| `GET` / `POST` | `/api/admin/galleries` | Listar ou criar galerias (admin). |
| `POST` | `/api/admin/uploads` | Emitir URLs assinadas para upload em lote (admin). |
| `POST` | `/api/admin/derivatives` | Gerar prévias com marca d’água (admin). |
| `POST` | `/api/admin/anonymize` | Anonimizar dados de cliente (admin). |

As rotas administrativas aceitam o cookie de sessão ou `Authorization: Bearer <JWT>` com assinatura HS256, `role` igual a `admin` e `sub` textual. Para habilitar o login, configure `ADMIN_EMAIL` e `ADMIN_PASSWORD_HASH`. Remova a configuração legada `ADMIN_PASSWORD`.

No PowerShell, gere o hash com um prompt que oculta a senha:

```powershell
$adminPassword = Read-Host -AsSecureString 'Senha administrativa'
$env:MARIANA_HASH_INPUT = [System.Net.NetworkCredential]::new('', $adminPassword).Password
try {
  npx tsx -e "import { ADMIN_PASSWORD_COST, ScryptHasher } from './src/infrastructure/security/scrypt-hasher'; new ScryptHasher(ADMIN_PASSWORD_COST).hash(process.env.MARIANA_HASH_INPUT!).then(console.log)"
} finally {
  Remove-Item Env:MARIANA_HASH_INPUT
  $adminPassword.Dispose()
}
```

Defina o resultado como `ADMIN_PASSWORD_HASH` no ambiente de deploy. No arquivo `.env` lido pelo Next.js, escape cada delimitador `$` como `\$` para evitar expansão de variáveis.

No aceite, checkout e compra, reutilize a mesma `idempotencyKey` ao repetir a mesma operação. No checkout público, o cliente gera um `downloadToken` aleatório de 32 bytes em hexadecimal, envia-o no JSON e guarda-o para solicitar o original. Envie `galleryId`, `photoId` e `downloadToken` no corpo de `POST /api/galleries/download`. Guarde o mesmo código durante retentativas do checkout. Uma foto pública pode ser comprada por pedidos distintos. Cada comprovante dá acesso às fotos do próprio pedido enquanto ele estiver pago ou entregue. Pedidos públicos antigos sem comprovante cadastrado requerem reemissão por um fluxo autorizado.

## Preview e demonstração

**Produção:** ainda não há URL configurada no repositório.

Para explorar as telas funcionais, execute a aplicação localmente e use os dados de demonstração.
