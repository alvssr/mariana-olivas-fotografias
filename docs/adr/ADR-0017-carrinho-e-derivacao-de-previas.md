# ADR-0017 — Carrinho de álbuns e derivação de prévias independente de fontes

- **Status:** Implementado
- **Relacionados:** ADR-0005, ADR-0006, ADR-0007, ADR-0008 e ADR-0013

## Contexto

Fotos públicas e extras privados tinham fluxos de cobrança separados. O comprador precisa revisar o desconto de cada álbum, pagar em uma cobrança e recuperar o pedido. O gerador de prévias rasterizava texto SVG com uma fonte do sistema, o que falhava em ambientes sem Fontconfig.

## Decisão

- A vitrine devolve apenas um indicador agregado de disponibilidade de álbuns privados não expirados (`READY` e `DELIVERED` são os estados publicados legados). Não devolve IDs, títulos ou capas privadas antes do PIN.
- Para venda pública, a chave da prévia só é publicada após a derivação. Carrinho e compra avulsa validam esse estado no servidor antes de emitir cobrança; a vitrine desabilita a seleção enquanto não houver prévia.
- O carrinho agrupa por `albumId`. O desconto é calculado por foto cobrada de cada álbum, após deduzir a cota privada, com arredondamento por unidade e mínimo de um centavo. Vídeos extras não entram no cálculo da faixa. O servidor relê preço, cota e mídias; divergência de quantidade cobrada ou valor exige revisão antes da cobrança.
- O checkout do carrinho exige nome completo e e-mail do pagador para criar o cliente no Asaas quando ainda não existe cadastro para o documento. O esquema Zod é compartilhado entre interface e servidor. Pelo princípio de minimização (LGPD, Art. 6º, III), o nome não é gravado no pedido; o e-mail também serve para a entrega quando o envio está configurado.
- Um pedido `ALBUM` sem `galleryId` representa o carrinho. O pedido identifica suas mídias pelos IDs e grava o preço efetivo em seus itens. As mídias privadas excedentes são reservadas por álbum na mesma transação; as públicas continuam vendáveis em outros pedidos. Webhook e conciliação administrativa confirmam ou liberam apenas as reservas privadas pertencentes ao pedido. Originais públicos exigem comprovante de um pedido pago e vínculo com a mídia; os privados continuam exigindo PIN.
- O comprovante opaco é guardado no navegador e pode ser enviado ao e-mail definido no checkout. O link usa fragmento de URL, removido ao abrir a vitrine; a API recebe o comprovante no corpo e o banco mantém somente seus hashes. CPF/CNPJ, PINs e URLs assinadas não são salvos no navegador. A recuperação por e-mail usa Resend quando `RESEND_API_KEY` e `ORDER_EMAIL_FROM` estão configurados; o reenvio é limitado e usa apenas o endereço já vinculado. Enquanto o pedido está pendente, a interface consulta o status a cada cinco segundos com a página visível. O botão secundário atende falhas de consulta.
- O Sharp compõe uma textura SVG repetida e inclinada formada por traços vetoriais embutidos. Os traços claros com contorno escuro mantêm contraste sobre fundos claros e escuros. A escala é limitada pelo tamanho do ladrilho e pela extensão do texto; o desenho não usa `<text>`, fontes do sistema nem Fontconfig. A saída continua sendo um JPEG separado, sem metadados do original.

## Embasamento teórico e científico

- **Money** (Fowler, *Patterns of Enterprise Application Architecture*) fundamenta a aplicação e o arredondamento do desconto em centavos inteiros.
- Kleppmann (*Designing Data-Intensive Applications*) fundamenta a reserva transacional e o reaproveitamento do checkout idempotente para conciliar falhas de comunicação com o gateway.
- **Complete mediation** (Saltzer & Schroeder) e **OWASP API1** fundamentam a validação de PIN e vínculo com o pedido antes de cada download.
- **Separation of Concerns** (Parnas) fundamenta a composição visual independente do original e de fontes instaladas no host.

## Referências de implementação e mercado

- [Asaas](https://docs.asaas.com/): cobrança e confirmação por webhook.
- [Resend](https://resend.com/docs/api-reference/emails/send-email): API de e-mail transacional consumida via HTTP, sem novo SDK.
- [Sharp](https://sharp.pixelplumbing.com/api-composite/): composição da textura SVG no JPEG.

## Consequências e trade-offs

- Não exige migração de pedidos legados. A recuperação por e-mail depende de remetente verificado no Resend e `APP_URL` apontando para o site público.
- O navegador guarda apenas comprovantes de pedidos. Cada comprovante autoriza acesso aos originais públicos comprados; quem tiver acesso ao navegador ou ao link consegue recuperar esses originais.
- A textura cobre o alfabeto latino básico, acentos comuns, números e sinais previstos; demais caracteres aparecem como `?`. A regra vale para novas derivações. Prévias já geradas continuam disponíveis.
