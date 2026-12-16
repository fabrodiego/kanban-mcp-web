# kanban-mcp-web

Painel web, **somente leitura**, do quadro de tarefas [kanban-mcp](https://github.com/fabrodiego/kanban-mcp).
Mostra os cards de cada projeto em colunas por status, com detalhe e histórico de cada card.
Quem altera o quadro continua sendo o servidor MCP; este painel só lê o banco.

## Como funciona

- **Monólito TypeScript:** servidor Node/Express (`server/`) que entrega a API (`/api`) e o front Angular (`web/`) no mesmo endereço.
- **Mesmo login do quadro:** e-mail e senha conferidos no hash argon2id dos usuários do kanban-mcp. Sessão em cookie `HttpOnly`, `Secure` e `SameSite=Strict`, válida por 12 horas.
- **Acesso por projeto:** cada usuário vê só as abas dos projetos liberados para ele. Projeto sem acesso responde 404.
- **Banco:** lê o schema do quadro (`card`, `evento` e algumas colunas de `usuario`) e guarda acessos, sessões e tentativas de login no próprio schema.
- **Proteções:** 5 erros seguidos bloqueiam o login por 15 minutos, a mensagem de erro não revela se o e-mail existe, a API só aceita JSON e há Content-Security-Policy rígida (sem script inline).

## Configuração

| Variável | Descrição |
|---|---|
| `PUBLIC_URL` | URL pública (define o cookie `Secure` quando é https) |
| `SESSION_SECRET` | Segredo do HMAC das sessões (mín. 32 caracteres) |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Conexão com o PostgreSQL |
| `DB_SCHEMA` | Schema do painel (padrão `kanban_mcp_web`). Precisa existir e ser do usuário do banco |
| `DB_SCHEMA_QUADRO` | Schema do quadro, só leitura (padrão `kanban_mcp`) |
| `PORT` | Porta HTTP (padrão 8080) |

As migrações (`server/migrations/*.sql`) rodam sozinhas quando o servidor sobe.

## Acessos

```bash
node dist/cli/acesso.js conceder pessoa@example.com nome-do-projeto
node dist/cli/acesso.js revogar pessoa@example.com nome-do-projeto
node dist/cli/acesso.js listar [email]
node dist/cli/acesso.js projetos      # projetos que existem no quadro
```

## Desenvolvimento

Precisa de Node 22 ou mais novo.

```bash
npm ci && npm --prefix web ci
npm run build:web && npm run build
npm test
```

O teste de ponta a ponta (`server/src/app.test.ts`) roda contra um PostgreSQL real e só executa com `TEST_DB_HOST`
definido (opcionais: `TEST_DB_PORT`, `TEST_DB_USER`, `TEST_DB_PASSWORD`, `TEST_DB_NAME`, padrão `kanban_mcp_web_teste`).
Ele **apaga e recria** os schemas `kanban_mcp` e `kanban_mcp_web` desse banco.
