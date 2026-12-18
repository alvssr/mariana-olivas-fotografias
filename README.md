# Mariana Olivas Fotografias

Aplicação web para o estúdio Mariana Olivas Fotografias. A API recebe pedidos de orçamento, registra o aceite de propostas com sinal, processa compras de fotos e controla a entrega de originais em galerias privadas e eventos públicos.

**Etapa 3 concluída.** O repositório inclui 14 rotas HTTP, adaptadores de infraestrutura, dados de demonstração e testes. As telas da Etapa 4 têm como referência os [layouts do Stitch](design/stitch) e o [sistema de design](docs/DESIGN_SYSTEM_STITCH.md).

## Executar os testes

Use Node.js 24 e npm. Os testes de integração HTTP usam repositórios em memória e podem ser executados sem credenciais de serviços externos.

```sh
git clone https://github.com/alvssr/mariana-olivas-fotografias.git
cd mariana-olivas-fotografias
npm ci
npm run typecheck
npm run lint
npm run test:run
```

Para acompanhar os testes durante o desenvolvimento, execute `npm test`.

## Executar a API localmente

### 1. Configurar o ambiente

Com as dependências instaladas, crie um banco PostgreSQL de desenvolvimento e disponibilize uma instância Redis. Copie [.env.example](.env.example) para `.env` na raiz do projeto. No PowerShell, use `Copy-Item .env.example .env`.

Preencha as variáveis conforme o [schema de ambiente](src/infrastructure/config/env.ts). O container da API valida a configuração completa ao ser inicializado.

| Serviço | Variáveis | Configuração local |
| --- | --- | --- |
| Aplicação | `NODE_ENV`, `APP_URL`, `PORT` | `development`, `http://localhost:3000`, `3000` |
| PostgreSQL | `DATABASE_URL` | URL de conexão com o banco de desenvolvimento |
| Redis | `REDIS_URL` | URL da instância que limita as tentativas de PIN |
| Autenticação | `JWT_SECRET` | Segredo aleatório de pelo menos 32 caracteres |
| Cloudflare R2 | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Credenciais e bucket privado de desenvolvimento |
| Asaas | `ASAAS_API_KEY`, `ASAAS_WEBHOOK_SECRET`, `ASAAS_BASE_URL` | Use o sandbox em `https://api-sandbox.asaas.com/v3` |

Mantenha o arquivo `.env` fora do Git. Use apenas dados fictícios e credenciais de teste no ambiente local.

### 2. Preparar o banco e iniciar o servidor

O Next.js lê o arquivo `.env` automaticamente. Para o `psql` e o script de seed, carregue também `DATABASE_URL` na sessão do terminal. Confira se a variável aponta para o banco de desenvolvimento antes de executar a [migração inicial](drizzle/0000_init.sql).

No PowerShell, com `psql` disponível no PATH, execute cada comando após o anterior concluir com sucesso.

```powershell
$env:DATABASE_URL = node --env-file=.env -p "process.env.DATABASE_URL"
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0000_init.sql
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0001_public_download_token.sql
psql --dbname="$env:DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0002_gallery_original_access.sql
npm run seed
npm run dev
```

O [seed](src/infrastructure/db/seed.ts) é opcional e pode ser repetido. Ele preserva registros existentes com os mesmos IDs e cria exemplos de portfólio, pacotes e pedidos. As URLs do portfólio são ilustrativas. O script grava as chaves das fotos no banco e não envia arquivos ao R2.

| Dado de demonstração | Valor |
| --- | --- |
| Galeria privada | `demo-private` |
| PIN exclusivo de desenvolvimento | `246810` |
| Foto com pedido pago | `demo-1-photo` • `demo-1-order` |
| Foto com pagamento pendente | `demo-2-photo` • `demo-2-order` |

### 3. Testar o acesso à galeria

Com o servidor em execução, abra outro terminal PowerShell e faça uma requisição à galeria de demonstração.

```powershell
$body = @{ galleryId = "demo-private"; pin = "246810" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/galleries/unlock" -ContentType "application/json" -Body $body
```

Uma resposta com `unlocked: true` confirma o PIN. O checkout e o download privado também exigem o PIN no corpo de cada requisição. Após cinco tentativas incorretas em cinco minutos, a API responde com HTTP 429 e informa o tempo de espera em `Retry-After`.

## Referência da API

Envie JSON nas requisições POST e PATCH. Use parâmetros de consulta nas requisições GET. Os [DTOs Zod](src/application/dtos) definem os campos e as respostas. Valores monetários são inteiros em centavos.

| Método | Rota | Operação |
| --- | --- | --- |
| POST | `/api/quotes` | Solicitar orçamento com consentimento de privacidade |
| POST | `/api/proposals/accept` | Aceitar proposta e gerar cobrança do sinal |
| POST | `/api/galleries/unlock` | Validar PIN |
| POST | `/api/galleries/checkout` | Finalizar seleção e calcular fotos extras |
| POST | `/api/galleries/download` | Solicitar URL temporária do original pago |
| GET | `/api/store/photos` | Listar prévias por `galleryId`, com `cursor` e `limit` opcionais |
| POST | `/api/store/purchase` | Comprar fotos de evento |
| POST | `/api/webhooks/payments` | Processar eventos Asaas autenticados por `asaas-access-token` |
| PATCH | `/api/admin/quotes/status` | Atualizar situação do orçamento |
| POST | `/api/admin/proposals` | Criar proposta |
| GET | `/api/admin/dashboard` | Consultar indicadores ou exportar extrato com `format=csv` |
| POST | `/api/admin/uploads` | Solicitar URLs de upload em lote |
| POST | `/api/admin/derivatives` | Gerar prévias com marca d’água |
| POST | `/api/admin/anonymize` | Anonimizar dados de cliente |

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

No aceite, checkout e compra, reutilize a mesma `idempotencyKey` ao repetir a mesma operação. No checkout público, o cliente gera um `downloadToken` aleatório de 32 bytes em hexadecimal, envia-o no JSON e guarda-o para solicitar o original. Envie `galleryId`, `photoId` e `downloadToken` no corpo de `POST /api/galleries/download`. Guarde o mesmo código durante retentativas do checkout. Compras públicas realizadas antes da migração não têm comprovante emitido e requerem reemissão por um fluxo autorizado.

## Organização do código

| Diretório | Responsabilidade |
| --- | --- |
| [src/domain](src/domain) | Entidades, objetos de valor, precificação e políticas de acesso |
| [src/application](src/application) | Casos de uso, contratos e validação |
| [src/infrastructure](src/infrastructure) | Drizzle, PostgreSQL, Redis, R2, Sharp, Asaas e composição das dependências |
| [src/presentation/http](src/presentation/http) | Autorização HTTP, handlers e tradução de erros |
| [src/app/api](src/app/api) | Rotas do Next.js App Router |
| [tests](tests) | Testes unitários, de integração e de segurança |

Consulte as [decisões de arquitetura](docs/adr), a [política de acesso aos originais](docs/adr/ADR-0007-http.md) e as [diretrizes de desenvolvimento](AGENTS.md).
