# ADR-0020 — Entrega segura de originais

## Contexto

Após a confirmação do pagamento, o comprador precisa receber e baixar os originais da compra. O estúdio também precisa compartilhar a mesma forma de acesso por WhatsApp.

## Decisão

- Reutilizar o comprovante opaco de sete dias do ADR-0018. A confirmação do webhook e a conciliação manual registram o hash na mesma transação da liquidação. O e-mail é enviado após o commit, uma vez por confirmação, ao endereço do pedido. O Admin pode emitir um comprovante independente para copiar ou compartilhar.
- A página `/entrega` recebe o comprovante no fragmento e consulta o servidor por POST sem cache. A autorização revalida pagamento, disputa, expiração, pertença ao pedido, prazo do álbum e PIN quando privado. Nomes de arquivos privados ficam ocultos até a autorização com PIN.
- O navegador conserva, em `sessionStorage`, apenas o comprovante do checkout em andamento. Originais passam por memória temporária para iniciar downloads individuais ou em lote. A leitura do objeto pede `no-store` e as URLs do storage duram até 120 segundos, respeitando prazos mais curtos do álbum e do comprovante.

## Embasamento teórico e científico

*Complete mediation* (Saltzer & Schroeder) e OWASP API1 fundamentam a validação por mídia. O isolamento transacional (Kleppmann, *DDIA*) vincula a emissão à liquidação. A minimização da retenção local segue o princípio de necessidade da LGPD.

## Referências de implementação

[Cloudflare R2: URLs pré-assinadas](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [MDN: Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Cache-Control) e [Resend: chaves de idempotência](https://resend.com/docs/dashboard/emails/idempotency-keys).

## Consequências e trade-offs

O envio automático depende do Resend configurado e de um e-mail registrado. Em falha de envio, a compra continua liquidada e o carrinho ou o Admin pode emitir novo link. O download em lote usa anexos separados; as ações individuais permanecem disponíveis quando o navegador bloqueia downloads automáticos.
