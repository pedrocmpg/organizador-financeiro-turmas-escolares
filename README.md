# Caixa da turma

Site pra organizar o dinheiro da turma da escola: mensalidade por aluno e por mês, quanto cada um já pagou e quanto falta, outras entradas (rifa, doação, venda), saídas, anotações e saldo em caixa.

- **Login com usuários individuais.** O administrador cria as contas e escolhe o papel de cada uma:
  - **Administrador:** mexe em tudo, inclusive mensalidade, meses, usuários e quem pode ver.
  - **Pode editar:** lança pagamentos, entradas, saídas e anotações.
  - **Só vê:** consulta o caixa.
- **Histórico de alterações:** cada salvamento registra quem fez, quando e o que mudou. O admin pode restaurar qualquer versão antiga, e a restauração também entra no histórico.
- **Quem pode ver:** por padrão, só quem tem usuário. O admin pode liberar a leitura pra qualquer pessoa com o link; editar continua exigindo login.
- Roda no **Cloudflare Pages** com **Pages Functions** e banco **D1**. Tudo cabe no plano grátis, sem servidor nem Supabase.

## Estrutura

```
public/index.html          página (HTML + CSS)
public/app.js              lógica da página
public/_headers            cabeçalhos de segurança (CSP, anti-iframe etc.)
functions/api/_middleware.js  erros em JSON, bloqueio de origem externa, sessão
functions/api/*.js         me, configurar, login, sair, senha, state, historico, restaurar, usuarios, config
lib/seguranca.js           senhas (PBKDF2), sessões, limite de tentativas
lib/estado.js              validação dos dados e descrição das mudanças (histórico)
migrations/0001_inicial.sql   tabelas do D1
wrangler.toml              config do Pages + binding do D1 "DB"
```

## Rodar no seu PC

```bash
npm install
cp .dev.vars.example .dev.vars   # no Windows: copy .dev.vars.example .dev.vars
npm run db:local                 # cria as tabelas no banco local
npm run dev                      # http://localhost:8788
```

## Publicar no Cloudflare

```bash
npx wrangler login

# 1. crie o banco e cole o "database_id" que aparecer no wrangler.toml
npx wrangler d1 create caixa-db

# 2. crie as tabelas no banco de produção
npm run db:remoto

# 3. (só se ainda não existir) projeto e chave de configuração
npx wrangler pages project create caixa-da-turma --production-branch production
npx wrangler pages secret put ADMIN_PASSWORD --project-name caixa-da-turma

# 4. publique
npm run deploy
```

No **primeiro acesso** ao site aparece a tela de criar o administrador. Ela pede a chave de configuração (o `ADMIN_PASSWORD`), seu nome, um usuário e uma senha. Depois disso essa tela some pra sempre e o site passa a pedir login.

## Segurança

- Senhas guardadas só como hash PBKDF2-SHA256 (100 mil iterações, salt próprio por usuário).
- Sessão em cookie `HttpOnly`, `Secure` e `SameSite=Strict`, com o prefixo `__Host-`, que dura 14 dias. No banco fica só o hash do token.
- Pedidos de escrita vindos de outro site são recusados (checagem de `Origin`).
- Login bloqueado por 15 minutos depois de 5 senhas erradas no mesmo usuário, ou 20 no mesmo IP.
- O servidor valida e limpa todos os dados antes de salvar, e confere o papel de quem salva. Quem pode editar não consegue mudar as configurações, nem mexendo no navegador.
- Trocar a senha ou desativar alguém derruba as sessões abertas dessa pessoa.
- Cabeçalhos de segurança: CSP sem script inline, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, HSTS.
- Backup: o histórico guarda até 2.000 versões, e o admin pode baixar um `.json` em Configurações. O D1 ainda tem o Time Travel do Cloudflare (7 dias no plano grátis).

## Comandos úteis

```bash
npx wrangler d1 execute caixa-db --remote --command "SELECT id, usuario, nome, papel, ativo FROM usuarios"
npx wrangler d1 time-travel info caixa-db   # ponto de restauração do banco inteiro
```
