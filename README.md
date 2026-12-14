# Mariana Olivas Fotografias

## Resumo executivo

Backend em desenvolvimento para apoiar a operação de um estúdio de fotografia: recebe pedidos de orçamento, registra propostas e sinal, organiza galerias de fotos e processa pedidos de compra e entrega de originais. O público-alvo do produto é o estúdio e seus clientes; o repositório também demonstra uma API organizada em camadas para quem avalia sua implementação técnica.

**Escopo atual:** a API possui rotas implementadas para os fluxos descritos abaixo. A página inicial do Next.js ainda é uma tela provisória, e os HTMLs em `design/stitch/` são referências visuais — não páginas conectadas à aplicação.

## Principais funcionalidades

- Cadastro de pedidos de orçamento com consentimento de privacidade e atualização de status.
- Criação e aceite de propostas, com geração de cobrança do sinal.
- Acesso a galerias privadas com PIN e limitação de tentativas.
- Seleção de fotos, cálculo de extras e checkout idempotente.
- Listagem e compra de fotos de eventos públicos.
- Geração de prévias com marca d’água e emissão de links temporários para originais; o caso de uso de upload em lote está implementado na camada de aplicação, mas ainda não possui uma rota Next registrada.
- Integração com webhooks de pagamento Asaas, verificação de autenticidade e processamento idempotente.
- Dashboard financeiro em JSON ou CSV e anonimização de dados de clientes.
- Autorização JWT para operações administrativas.

## Stack tecnológica

| Tecnologia | Papel neste projeto |
| --- | --- |
| Next.js 16 e React 19 | App Router, endpoints HTTP e página inicial provisória. |
| TypeScript 5 | Tipagem estática; o `tsconfig.json` habilita `strict`. |
| Zod 4 | Validação de DTOs e variáveis de ambiente. |
| Drizzle ORM e PostgreSQL (`pg`) | Persistência, repositórios e transações; o schema inicial está em `drizzle/0000_init.sql`. |
| ioredis | Rate limiting distribuído das tentativas de PIN. |
| AWS SDK para S3 e Cloudflare R2 | Armazenamento de arquivos e criação de URLs temporárias para upload/download. |
| Sharp | Processamento de imagens e marca d’água. |
| Asaas | Criação de cobranças e integração de webhooks de pagamento. |
| `jose` e `scrypt` (Node.js) | Verificação de tokens JWT administrativos e hash de PINs. |
| Tailwind CSS 4 | Estilos da página inicial e pipeline CSS do Next/Turbopack. |
| Vitest, ESLint e TypeScript | Testes, lint e verificação de tipos. |

O repositório não contém integração com CMS nem endereço de produção configurado.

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
└── presentation/http/        # Handlers compartilhados, respostas e erros HTTP
```

`tests/` contém testes unitários, de integração HTTP e cenários de segurança, com fakes em memória para os fluxos que não dependem de serviços externos. As dependências concretas são montadas em `infrastructure/composition`; os casos de uso recebem portas da camada de aplicação. Valores monetários são persistidos em centavos inteiros. As decisões registradas estão em [`docs/adr/`](docs/adr/).

`design/stitch/` mantém protótipos HTML e tokens de design como material de referência. Os componentes de interface e os fluxos visuais ainda não foram implementados como telas funcionais em `src/`.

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

Edite `.env` com os valores do seu ambiente. O arquivo [`src/infrastructure/config/env.ts`](src/infrastructure/config/env.ts) define e valida as variáveis: `NODE_ENV`, `APP_URL`, `PORT`, `DATABASE_URL`, `JWT_SECRET`, `REDIS_URL`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `ASAAS_API_KEY`, `ASAAS_WEBHOOK_SECRET` e `ASAAS_BASE_URL`. O exemplo usa placeholders; substitua-os por valores locais ou credenciais de sandbox antes de chamar as rotas que usam essas integrações. Não versione `.env`.

### Banco, seed e servidor

Com PostgreSQL disponível, carregue as variáveis para a sessão do terminal, aplique a migração e inicie a aplicação:

```sh
set -a
. ./.env
set +a
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0000_init.sql
npm run seed
npm run dev
```

Abra `http://localhost:3000`. O seed é destinado a `development` e pode ser repetido; ele cria dados de demonstração no banco, mas não envia arquivos para o R2. Para operações que dependem do Redis, R2 ou Asaas, configure e disponibilize esses serviços. No Windows PowerShell, defina `DATABASE_URL` na sessão antes de executar a migração e o seed.

### Verificações

Os testes utilizam implementações em memória e não exigem credenciais de produção:

```sh
npm run typecheck
npm run lint
npm run test:run
```

Use `npm test` para executar o Vitest em modo de observação.

## API disponível

Envie JSON em requisições `POST` e `PATCH`; os DTOs em `src/application/dtos/` definem os contratos. Valores monetários são expressos em centavos inteiros.

| Método | Rota | Operação |
| --- | --- | --- |
| `POST` | `/api/quotes` | Criar pedido de orçamento. |
| `PATCH` | `/api/admin/quotes/status` | Atualizar status de orçamento (admin). |
| `POST` | `/api/admin/proposals` | Criar proposta (admin). |
| `POST` | `/api/proposals/accept` | Aceitar proposta e criar cobrança do sinal. |
| `POST` | `/api/galleries/unlock` | Validar PIN de galeria. |
| `POST` | `/api/galleries/checkout` | Finalizar seleção e calcular fotos extras. |
| `POST` | `/api/galleries/download` | Solicitar link temporário para originais autorizados. |
| `GET` | `/api/store/photos` | Listar fotos de uma galeria pública. |
| `POST` | `/api/store/purchase` | Comprar fotos de evento público. |
| `POST` | `/api/webhooks/payments` | Processar webhook Asaas autenticado. |
| `GET` | `/api/admin/dashboard` | Consultar dashboard ou exportar CSV (admin). |
| `POST` | `/api/admin/derivatives` | Gerar prévias com marca d’água (admin). |
| `POST` | `/api/admin/anonymize` | Anonimizar dados de cliente (admin). |

Rotas administrativas exigem `Authorization: Bearer <JWT>` com papel `admin`. O fluxo de galeria usa rate limiting; aceite, checkout e compra aceitam chave de idempotência. Consulte os DTOs e casos de uso para os detalhes dos campos e respostas.

## Preview e demonstração

**Produção:** ainda não há URL configurada no repositório.

Adicione capturas ou GIFs quando as telas funcionais estiverem disponíveis:

- Screenshot da página inicial: `docs/screenshots/home.png`
- Screenshot da galeria privada: `docs/screenshots/galeria-privada.png`
- GIF do fluxo de orçamento/checkout: `docs/screenshots/fluxo-orcamento.gif`

As imagens em `design/stitch/` são protótipos de referência, não capturas de uma aplicação em produção.
