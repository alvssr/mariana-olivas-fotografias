# ADR-0020 — Pós-fechamento e perfil do estúdio

## Contexto

O CRM precisa acompanhar a produção após o fechamento. O perfil administrativo precisa publicar o contato do estúdio e trocar a senha sem permitir que as sessões anteriores continuem válidas.

## Decisão

- O domínio define as transições consumidas pelo Kanban. Ganho e Evento agendado são a mesma etapa: novos fechamentos usam `WON`, e registros legados `EVENT_SCHEDULED` aparecem na mesma coluna. Ambos seguem diretamente para `EDITING_AND_ALBUM` e depois `ALBUM_DELIVERED`; a data permanece ocupada. Um vínculo opcional aponta para um álbum privado existente, sem duplicar seu nome ou PIN. Um vínculo pode ser preenchido depois do ganho, inclusive para leads anteriores à migration. O PIN continua armazenado apenas como hash; para compartilhar, gere um novo PIN no painel e envie-o separado do link.
- Nome, e-mail público e WhatsApp são editados no perfil e mantidos no conteúdo da vitrine. O Álbum Exclusivo monta `wa.me` com uma mensagem fixa e usa o e-mail do estúdio enquanto não houver WhatsApp cadastrado. O e-mail público é independente do `ADMIN_EMAIL` usado para login.
- O retorno no Kanban move um passo, sem alterar os vínculos do lead. Da edição, o retorno é para `WON`, inclusive quando o lead veio de `EVENT_SCHEDULED`. O ganho só volta para Proposta Enviada se a proposta estiver enviada ou visualizada; isso preserva o fechamento de propostas já aceitas. Novo Orçamento e Perdido não têm retorno.
- A senha inicia com o hash scrypt configurado em `ADMIN_PASSWORD_HASH`. A troca exige confirmação idêntica para evitar erros de digitação e, pela política do estúdio, no mínimo oito caracteres com número, letra e símbolo. Após reautenticar com a senha atual, persiste-se um novo hash com o mesmo custo e altera-se atomicamente a versão da credencial. A autorização só aceita sessões da versão vigente, inclusive quando um login iniciado antes da troca termina depois dela. O hash configurado no ambiente não é usado depois da primeira troca.

## Embasamento e referências

Máquinas de estados fechadas concentram invariantes do fluxo (Martin, *Clean Architecture*). A chave estrangeira evita vínculos órfãos, e a atualização condicional protege a versão da credencial contra trocas concorrentes (Kleppmann, *Designing Data-Intensive Applications*; [PostgreSQL](https://www.postgresql.org/docs/current/transaction-iso.html)). A reautenticação, o limite de tentativas e a revalidação da sessão seguem *complete mediation* (Saltzer & Schroeder), [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) e [NIST SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html).

## Consequências

Aplicar `0020_crm_quote_album.sql`, `0021_studio_whatsapp.sql` e `0022_admin_password_rotation.sql` antes de publicar a aplicação. Sessões existentes começam na versão zero e são invalidadas na primeira troca de senha. O cadastro de WhatsApp é opt-in no perfil; nenhum número é presumido.
