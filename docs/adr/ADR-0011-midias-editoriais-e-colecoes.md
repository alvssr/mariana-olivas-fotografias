# ADR-0011 — Mídias Editoriais do Portfólio, Coleções e Imagem de Referência em Depoimentos

- **Status:** Aprovado
- **Data:** 2026-12-19
- **Relacionados:** ADR-0006, ADR-0008, ADR-0010

## Contexto

O portfólio administrativo aceitava apenas uma URL de imagem por ensaio, sem upload real de arquivos, sem galeria múltipla por ensaio e sem agrupamento editorial em coleções (ex.: Casamentos, Gestações, Gastronomia, Editoriais). Os depoimentos exibidos na home eram estáticos e não possuíam imagem de referência gerenciável pelo painel. Era necessário evoluir esses dois contextos preservando a compatibilidade da vitrine pública e as regras de acesso a mídias privadas no bucket Cloudflare R2 já adotadas pelo projeto.

## Decisão

### 1. Upload direto via URLs pré-assinadas

- O painel administrativo solicita tickets de upload ao caso de uso `RequestContentImageUploadUseCase` (`POST /api/admin/content/uploads`), com escopo explícito `portfolio | collection | testimonial`.
- O navegador envia os bytes diretamente ao bucket privado via `PUT` na URL pré-assinada; o servidor nunca intermedeia o corpo binário.
- Formatos aceitos: JPEG, PNG e WebP, com limite de 50 MB por arquivo e lote máximo configurável em `src/application/shared/content-upload-limits.ts`.
- O caminho interno segue o prefixo do escopo (`portfolio/uploads/...` ou `testimonials/uploads/...`) e é persistido como URL interna `/api/media/<key>`.

### 2. Entrega pública de imagens editoriais

- A rota `GET /api/media/[...key]` valida o prefixo em `resolvePublicMediaKey` (somente `portfolio/` e `testimonials/`), bloqueia path traversal e chaves de galerias privadas, e responde com redirecionamento temporário para uma URL de download assinada de curta duração (300 s).
- A URL persistida permanece estável mesmo com rotação de credenciais do bucket.
- URLs `http(s)` legadas continuam aceitas pelo schema `contentImageUrlSchema`, mantendo compatibilidade com dados existentes.

### 3. Portfólio com múltiplas imagens por ensaio

- `PortfolioItem` passa a manter `images: string[]` (deduplicada, até 30 imagens) e `imageUrl` como capa; a capa deve obrigatoriamente pertencer a `images`.
- Ao remover a capa atual sem indicar nova capa, o domínio seleciona automaticamente a primeira imagem restante.
- A vitrine pública recebe `images` além de `imageUrl`, permitindo galeria em lightbox sem quebrar consumidores que leem apenas a capa.

### 4. Coleções editoriais com capa

- Nova entidade `PortfolioCollection` (nome, descrição, capa opcional, ordem, publicação) e tabela `portfolio_collections`.
- `portfolio_items.collection_id` referencia a coleção com `ON DELETE SET NULL`; a exclusão de uma coleção desvincula os ensaios antes de removê-la, preservando o acervo.
- A capa da coleção pode ser enviada no upload ou escolhida entre as fotos de ensaios vinculados à coleção no painel.
- A listagem pública usa a capa explícita ou, na ausência dela, a capa do primeiro ensaio publicado da coleção.
- A home exibe apenas coleções publicadas. Se nenhuma capa estiver disponível no acervo, o card fica sem foto.

### 5. Depoimentos com imagem de referência

- `Testimonial.imageUrl` torna-se opcional e pode ser preenchida por upload direto ou selecionando a capa de um ensaio existente do portfólio.
- O endpoint público `GET /api/testimonials` lista apenas depoimentos publicados. A home exibe o relato sem foto quando não há imagem de referência e comunica os estados de vazio e indisponibilidade sem inserir conteúdo demonstrativo.

## Embasamento teórico e científico

- **Separation of Concerns e Regra da Dependência** (Dijkstra/Parnas; Martin, *Clean Architecture*): domínio e casos de uso concentram validação de capa, limites e vínculos; UI apenas orquestra formulários e chamadas HTTP.
- **Privacy by Design e minimização** (Cavoukian; LGPD): bucket privado com URLs assinadas de curta duração e entrega via rota de mediação com allowlist de prefixos.
- **Complete mediation e prevenção de IDOR** (Saltzer & Schroeder, 1975; OWASP API1): o handler de mídia valida o prefixo permitido e bloqueia traversal antes de assinar qualquer download.
- **Integridade referencial** (Kleppmann, *Designing Data-Intensive Applications*): desvinculação explícita de ensaios ao excluir coleção evita perda de dados do portfólio.
- **Compatibilidade evolutiva de contratos**: novos campos aditivos (`images`, `collectionId`, `collections`) preservam o consumo existente de `imageUrl`.

## Referência open-source e mercado

- Cloudflare R2 / AWS S3 SDK com URLs pré-assinadas `PUT`/`GET` e `@aws-sdk/s3-request-presigner`.
- Drizzle ORM para migração `drizzle/0008_content_media_collections.sql` (coluna `images jsonb`, FK `collection_id`, tabela `portfolio_collections`, `testimonials.image_url` anulável).
- Zod para validação de DTOs de upload, coleções e ensaios.
- Referências visuais do Stitch: `galeria_de_portfolio_por_categoria` e `home_editorial`.

## Consequências e trade-offs

- (+) Upload real em lote, galeria múltipla e curadoria por coleções sem depender de URLs externas.
- (+) Bucket permanece privado e a exposição pública fica restrita a prefixos editoriais permitidos.
- (+) Compatibilidade preservada com itens que usam apenas `imageUrl` e com URLs legadas.
- (−) A rota `/api/media/...` adiciona um redirecionamento por requisição de imagem; o cache HTTP do `next/image` mitiga o custo.
- (−) Arquivos removidos do ensaio/coleção não são apagados automaticamente do bucket nesta entrega, exigindo rotina futura de limpeza de órfãos.
- (−) A migração precisa preencher `images` a partir de `image_url` para itens existentes.
