# ADR-0025 — Contrato administrativo após o aceite

## Contexto

A fotógrafa precisa preparar um contrato para assinatura externa após o aceite, preservando a base comercial usada na cobrança do sinal.

## Decisão

O CRM abre o editor somente para propostas aceitas. As cláusulas são inicializadas com um modelo e os termos negociados disponíveis; cada proposta tem seu próprio texto editado na tabela `proposal_contracts`. O contrato lê valores, pacote e condições da proposta aceita, que não pode mais ter seu plano comercial editado. Dados do evento ausentes na proposta e o álbum associado são lidos do lead atual.

## Embasamento teórico/científico

A separação entre plano comercial e minuta segue a separação de responsabilidades (Martin, *Clean Architecture*). Autorização no servidor e validação na fronteira seguem o OWASP ASVS. A anonimização do lead remove os textos personalizados, que podem conter dados pessoais (LGPD, art. 18).

## Referência e consequências

A impressão nativa (`window.print`, CSS `@media print`) gera o documento via “Salvar como PDF”, sem conversor no servidor. Somente as cláusulas salvas aparecem no PDF. A assinatura ocorre no Gov.br; o link do WhatsApp usa o telefone normalizado e prepara uma mensagem para anexar manualmente o arquivo assinado. A minuta mantém apenas o último texto salvo; PDFs já baixados não são mantidos pelo sistema.
