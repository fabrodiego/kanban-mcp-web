-- Quem pode ver qual projeto no painel. usuario_id vem de kanban_mcp.usuario (sem FK:
-- o painel só tem leitura naquele schema).
CREATE TABLE acesso (
  usuario_id INT  NOT NULL,
  projeto    TEXT NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, projeto)
);

-- Sessões de login (guarda só o HMAC do token do cookie).
CREATE TABLE sessao (
  hash       TEXT PRIMARY KEY,
  usuario_id INT  NOT NULL,
  expira_em  TIMESTAMPTZ NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sessao_usuario ON sessao (usuario_id);

-- Bloqueio por tentativas, por e-mail (o painel não escreve em kanban_mcp.usuario).
CREATE TABLE tentativa (
  email         TEXT PRIMARY KEY,
  falhas        INT  NOT NULL DEFAULT 0,
  bloqueado_ate TIMESTAMPTZ
);
