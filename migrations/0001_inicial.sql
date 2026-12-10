-- Caixa da turma: usuários, sessões, versões do caixa (com histórico) e configurações.

CREATE TABLE usuarios (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario    TEXT    NOT NULL UNIQUE,          -- login, sempre minúsculo
  nome       TEXT    NOT NULL,
  senha      TEXT    NOT NULL,                 -- pbkdf2$iteracoes$salt$hash
  papel      TEXT    NOT NULL CHECK (papel IN ('admin', 'editor', 'leitor')),
  ativo      INTEGER NOT NULL DEFAULT 1,
  criado_em  INTEGER NOT NULL
);

CREATE TABLE sessoes (
  token_hash TEXT    PRIMARY KEY,              -- SHA-256 do token do cookie (o token em si nunca é salvo)
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  expira_em  INTEGER NOT NULL,
  criado_em  INTEGER NOT NULL
);
CREATE INDEX sessoes_usuario ON sessoes(usuario_id);

-- Cada salvamento vira uma versão nova. A versão mais alta é o estado atual.
CREATE TABLE versoes (
  id           INTEGER PRIMARY KEY,            -- número da versão (1, 2, 3…)
  estado       TEXT    NOT NULL,               -- JSON completo do caixa
  usuario_id   INTEGER,
  usuario_nome TEXT    NOT NULL,
  resumo       TEXT    NOT NULL,               -- JSON: lista de frases do que mudou
  criado_em    INTEGER NOT NULL
);

-- Tentativas de login erradas, pra bloquear força bruta.
CREATE TABLE falhas_login (
  chave     TEXT    NOT NULL,                  -- "u:<usuario>" ou "ip:<ip>"
  criado_em INTEGER NOT NULL
);
CREATE INDEX falhas_login_chave ON falhas_login(chave, criado_em);

CREATE TABLE config (
  chave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);
-- "login": só quem tem conta vê o caixa. "publico": qualquer um com o link vê (sem editar).
INSERT INTO config (chave, valor) VALUES ('visibilidade', 'login');
