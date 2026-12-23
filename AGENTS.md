# AGENTS.md — Mariana Olivas Fotografias

> **Instrução ao Agente de Desenvolvimento:** Leia este documento integralmente antes de criar qualquer diretório, arquivo ou dependência. Este documento estabelece as regras invioláveis de arquitetura, design system (Stitch), segurança, privacidade (LGPD), rastreabilidade científica/teórica e fluxo de desenvolvimento orientado a testes para o sistema **Mariana Olivas Fotografias**.
>
> **Regras de negócio consolidadas:** consulte `docs/RULES.md` (normativo) e os ADRs em `docs/adr/`, em especial ADR-0008 (semântica de álbuns e descoberta unificada), ADR-0009 (propostas versionadas, link/PIN e CRM) e ADR-0010 (feedback pós-download e prova social).

---

## 1. Escopo e Identidade do Projeto

- **Nome do Projeto:** Mariana Olivas Fotografias
- **Escopo Atual:** Aplicação Web Full-Stack Single-Tenant (exclusiva para o estúdio **Mariana Olivas Fotografias**), responsiva para desktop, tablet e mobile.
- **Fora de Escopo (Não Implementar Agora):** Funcionalidades multi-tenant, planos de assinatura SaaS, onboarding de outros fotógrafos ou split de pagamentos entre contas. *Motivo (YAGNI — Fowler / Extreme Programming):* evita complexidade acidental (*Brooks, 1986 — No Silver Bullet*) e acelera a entrega de valor real para o estúdio.
- **Core de Negócio (3 Pilares Unificados):**
  1. **Vitrine & Captação:** Portfólio editorial responsivo por categoria + funil multi-step de orçamento + página exclusiva de proposta comercial com aceite e sinal.
  2. **Área do Cliente & Loja de Fotos:** Acesso a galerias privadas via PIN, seleção de fotos inclusas no pacote, cálculo e checkout automático de fotos extras (*upsell*), download seguro em alta resolução sem marca d'água e loja pública de álbuns de eventos.
  3. **Painel Administrativo & Financeiro:** Dashboard analítico de receitas (estilo Banlek/Stripe — faturamento bruto/líquido, saldo disponível, a receber, ticket médio, origem da receita e extrato CSV), CRM de orçamentos (Kanban) e gestão/upload em lote de galerias.

---

## 2. Diretrizes Obrigatórias de UI/UX e Fidelidade ao Layout do Stitch

Os arquivos visuais e estruturais gerados pelo **Google Stitch** estarão disponíveis no repositório (ex.: `./design/stitch/` ou `./stitch/`). O agente **DEVE** inspecionar essa pasta antes de implementar qualquer componente de interface.

### 2.1 Regras de Consumo dos Arquivos do Stitch
1. **Inspeção Obrigatória Pré-Código:** Antes de criar páginas ou componentes em `src/presentation/`, liste e leia os arquivos HTML/CSS/React/Assets fornecidos na pasta do Stitch para mapear a hierarquia visual, espaçamentos, grids, tipografia e estados de interação.
2. **Fidelidade Visual e Semântica:** Reproduza fielmente o layout, a disposição de blocos, os grids assimétricos (*masonry*), os cards de KPI, os gráficos e os fluxos definidos pelo Stitch. Não substitua o layout aprovado por templates genéricos.
3. **Preservação Estrita dos Tokens de Design (Mariana Olivas Fotografias):**
   - `--color-primary`: `#1B3B2B` (Verde Floresta Profundo)
   - `--color-primary-hover`: `#12291E` (Verde Musgo Escuro)
   - `--color-secondary`: `#9EA7AD` (Prata Acetinado)
   - `--color-border`: `#D8DEE2` (Prata Névoa)
   - `--color-soft-highlight`: `#E8EFEA` (Verde Sálvia Suave)
   - `--color-background`: `#F8F9F8` (Off-White Mineral)
   - `--color-surface`: `#FFFFFF` (Branco Puro)
   - `--color-text-primary`: `#181C1A` (Grafite Profundo)
   - `--color-text-muted`: `#5C6661` (Cinza Ardósia)
   - **Tipografia:** Títulos em serifada editorial (`Cormorant Garamond`) e UI/dados/tabelas em sans-serif (`Plus Jakarta Sans`) com `tabular-nums` para valores monetários.
4. **Refatoração Limpa do Código Gerado pelo Stitch (*Separation of Concerns* — Dijkstra / Parnas, 1972):**
   - Código exportado por ferramentas de design costuma vir monolítico ou com dados estáticos *hardcoded*. O agente **DEVE** decompor os arquivos do Stitch em componentes atômicos/moleculares reutilizáveis (*Frost, Atomic Design*) dentro de `src/presentation/components/`.
   - **Proibição de Lógica de Negócio na UI:** Nenhuma regra de cálculo de fotos extras, validação de PIN, status de pedido ou chamada direta a SDKs externos pode permanecer nos componentes extraídos do Stitch. Toda ação do usuário deve invocar Server Actions / Route Handlers que delegam exclusivamente aos **Use Cases** da camada `src/application/`.
5. **Responsividade Real:** Garantir que todos os breakpoints (Desktop `1440px`, Tablet `768px` e Mobile `375px`) funcionem sem quebra de layout, com áreas de toque mínimas de `44x44px` (*Fitts's Law*) nas galerias de seleção.

---

## 3. Princípios Invioláveis de Engenharia

1. **Não Reinvente a Roda (*Reuse over Reinvention*):**
   - Antes de implementar qualquer utilitário transversal (validação de schema, ORM, processamento de imagem, autenticação, rate limiting, gráficos, hash de senha, sanitização), pesquise e utilize bibliotecas consolidadas open-source com **4+ estrelas/alta adoção e manutenção ativa no GitHub** (ex.: `zod`, `prisma` ou `drizzle-orm`, `sharp`, `jose`/`next-auth`, `@aws-sdk/client-s3`, `lucide-react`, `recharts` ou `tremor`).
   - Documente a escolha de cada biblioteca relevante em uma **ADR**.
2. **Embasamento Teórico e Científico Obrigatório:**
   - **Nenhuma regra de negócio, padrão arquitetural ou restrição de segurança pode ser adicionada sem justificativa explícita** ancorada na literatura de Engenharia de Software, Sistemas Distribuídos ou Segurança da Informação (ex.: *Robert C. Martin — Clean Architecture & SOLID*, *Martin Fowler — Patterns of Enterprise Application Architecture*, *Martin Kleppmann — Designing Data-Intensive Applications*, *OWASP ASVS / Top 10*, *Saltzer & Schroeder — The Protection of Information in Computer Systems*).
3. **Clean Architecture & SOLID:**
   - **Regra da Dependência (*Martin, 2017*):** `domain` não importa nada externo; `application` importa apenas `domain`; `infrastructure` implementa interfaces (`ports`) definidas em `application`; `presentation` consome `application` e adapta o layout do Stitch.
   - **Valores Monetários:** Sempre representados como inteiros em centavos (`Money` Value Object) para eliminar imprecisões de ponto flutuante (*IEEE 754*).
4. **Documentação de Decisões Arquiteturais (ADRs):**
   - Toda decisão estrutural deve ser registrada em `docs/adr/ADR-XXXX-titulo.md` contendo: *Contexto, Decisão, Embasamento Teórico/Científico, Referência Open-Source/Mercado e Consequências/Trade-offs*.

---

## 4. Segurança, Sigilo de Dados e Conformidade com a LGPD (Lei nº 13.709/2018)

1. **Proteção de Credenciais e `.gitignore` Rigoroso:**
   - Crie/atualize o `.gitignore` **na Etapa 0** bloqueando: `.env`, `.env.*` (exceto `.env.example` sem valores reais), chaves privadas (`*.pem`, `*.key`), bancos locais (`*.sqlite`, `*.db`), pastas de build (`.next/`, `dist/`, `node_modules/`), uploads temporários (`tmp/`, `uploads/`) e logs (`*.log`).
   - **Zero segredos no código:** Chaves de API (Asaas/Mercado Pago, armazenamento S3 compatível, Redis, banco de dados, `JWT_SECRET`) devem ser lidas exclusivamente via variáveis de ambiente validadas no boot da aplicação com `zod`.
2. **Privacidade e LGPD (*Privacy by Design — Cavoukian*):**
   - **Minimização de Dados (Art. 6º, III):** Coletar apenas dados estritamente necessários para orçamento, contrato e entrega (nome, e-mail, telefone/WhatsApp, dados do evento). Não coletar CPF a menos que exigido pelo gateway de pagamento no momento do checkout, e nunca armazená-lo em logs.
   - **Criptografia e Sigilo:**
     - PINs de galerias privadas e senhas administrativas devem ser armazenados exclusivamente como hashes criptográficos fortes (`Argon2id` ou `scrypt`), nunca em texto plano.
     - Arquivos originais em alta resolução (sem marca d'água) devem residir em bucket **privado** compatível com S3 (Supabase Storage atualmente; migração futura para Cloudflare R2, conforme ADR-0006), acessíveis apenas mediante autorização verificada no servidor (prevenção contra **IDOR — OWASP API1**) e emissão de *Presigned GET URLs* de curta duração (60–300s, ou menos se a autorização restante exigir).
   - **Sanitização de Logs:** Nunca logar tokens, PINs, payloads completos de webhook contendo dados pessoais sensíveis ou URLs assinadas.
   - **Direitos do Titular e Retenção:** Implementar mecanismo administrativo para exclusão/anonimização de dados de clientes e galerias expiradas, além de registro de aceite digital dos termos/política de privacidade na proposta comercial.

---

## 5. Estrutura de Diretórios (Clean Architecture)

```text
├── design/
│   └── stitch/                      # Arquivos originais exportados do Google Stitch (referência visual)
├── docs/
│   └── adr/                         # Architecture Decision Records (ADR-0001 em diante)
├── src/
│   ├── domain/                      # Núcleo puro (zero dependências de framework/infra)
│   │   ├── entities/                # PortfolioItem, QuoteRequest, Proposal, Gallery, GalleryPhoto, Order, Transaction
│   │   ├── value-objects/           # Money, Email, Phone, GalleryPin, PhotoSelectionSummary
│   │   ├── enums/                   # ProposalStatus, GalleryType, GalleryStatus, OrderType, OrderStatus, PaymentMethod
│   │   ├── services/                # PricingCalculator, MediaAccessPolicy
│   │   └── errors/                  # DomainError e exceções tipadas de negócio
│   ├── application/                 # Casos de uso e contratos (Ports)
│   │   ├── ports/                   # Repositories, StoragePort, WatermarkPort, PaymentGatewayPort, HasherPort, RateLimiterPort
│   │   ├── dtos/                    # Contratos de entrada/saída validados com Zod
│   │   └── use-cases/               # Casos de uso agrupados por contexto (quotes, proposals, galleries, public-store, billing, admin)
│   ├── infrastructure/              # Implementações concretas
│   │   ├── db/                      # Schema Prisma/Drizzle, migrations e repositórios concretos
│   │   ├── storage/                 # Storage privado compatível com S3 + processamento com Sharp
│   │   ├── payments/                # Gateway Pix/Cartão + verificador de assinatura de webhook
│   │   └── security/                # Argon2/scrypt hasher, Redis rate limiter, JWT/Session
│   └── presentation/                # Next.js App Router + Componentes fiéis ao Stitch
│       ├── app/
│       │   ├── (public)/            # Home, Portfólio, Fluxo de Orçamento, Proposta Exclusiva
│       │   ├── (client)/            # Acesso/Galeria Privada (Seleção & Upsell), Loja Pública de Eventos
│       │   ├── (admin)/             # Dashboard Financeiro, CRM Kanban, Gestão/Upload de Galerias
│       │   └── api/                 # Route Handlers e Webhook idempotente (/api/webhooks/payments)
│       └── components/              # Design System verde/prata extraído do Stitch (atoms, molecules, organisms)
└── tests/
    ├── unit/                        # Testes de entidades, Value Objects, PricingCalculator e Use Cases (com mocks/in-memory)
    ├── integration/                 # Testes de repositórios, transações ACID e webhook idempotente
    └── security/                    # Testes de IDOR, rate limiting, validação de PIN e sanitização
