import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { criarApp } from './app.js';
import { Autenticacao } from './auth.js';
import { lerConfig } from './config.js';
import { criarBanco, migrar } from './db.js';

const cfg = lerConfig();
const banco = criarBanco(cfg.db);
const aplicadas = await migrar(banco);
if (aplicadas.length) console.log(`Migrações aplicadas: ${aplicadas.join(', ')}`);

const app = criarApp({
  banco,
  schemaQuadro: cfg.db.schemaQuadro,
  sessionSecret: cfg.sessionSecret,
  publicUrl: cfg.publicUrl,
  pastaWeb: join(dirname(fileURLToPath(import.meta.url)), '..', 'public'),
});

const auth = new Autenticacao(banco, cfg.db.schemaQuadro, cfg.sessionSecret);
const limpeza = setInterval(() => auth.limparVencidas().catch((e) => console.error('Falha na limpeza:', e)), 60 * 60 * 1000);

const servidor = app.listen(cfg.porta, () => console.log(`kanban-mcp-web ouvindo na porta ${cfg.porta}`));

function encerrar() {
  clearInterval(limpeza);
  servidor.close(() => void banco.end().then(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', encerrar);
process.on('SIGINT', encerrar);
