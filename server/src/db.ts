import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { ConfigBanco } from './config.js';

export type Banco = pg.Pool;

export function criarBanco(cfg: ConfigBanco): Banco {
  return new pg.Pool({
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    max: 5,
    // Tabelas do painel sem prefixo; as do quadro sempre com o schema explícito.
    options: `-c search_path=${cfg.schema}`,
  });
}

const AQUI = dirname(fileURLToPath(import.meta.url));
// server/src/ (testes) e dist/ (build) ficam em alturas diferentes; a imagem copia para /app/migrations.
const PASTA_MIGRACOES =
  [join(AQUI, '..', 'migrations'), join(AQUI, '..', 'server', 'migrations')].find((p) => existsSync(p)) ??
  join(AQUI, '..', 'migrations');

/** Aplica, em ordem, os .sql de migrations/ que ainda não rodaram (no schema do painel). */
export async function migrar(banco: Banco, pasta = PASTA_MIGRACOES): Promise<string[]> {
  const cliente = await banco.connect();
  try {
    await cliente.query('SELECT pg_advisory_lock(7272)');
    await cliente.query(`CREATE TABLE IF NOT EXISTS migracao (
      nome TEXT PRIMARY KEY, aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const { rows } = await cliente.query<{ nome: string }>('SELECT nome FROM migracao');
    const feitas = new Set(rows.map((r) => r.nome));
    const arquivos = (await readdir(pasta)).filter((a) => a.endsWith('.sql')).sort();
    const aplicadas: string[] = [];
    for (const arquivo of arquivos) {
      if (feitas.has(arquivo)) continue;
      const sql = await readFile(join(pasta, arquivo), 'utf8');
      await cliente.query('BEGIN');
      try {
        await cliente.query(sql);
        await cliente.query('INSERT INTO migracao (nome) VALUES ($1)', [arquivo]);
        await cliente.query('COMMIT');
        aplicadas.push(arquivo);
      } catch (erro) {
        await cliente.query('ROLLBACK');
        throw new Error(`Falha na migração ${arquivo}: ${(erro as Error).message}`);
      }
    }
    return aplicadas;
  } finally {
    await cliente.query('SELECT pg_advisory_unlock(7272)').catch(() => undefined);
    cliente.release();
  }
}
