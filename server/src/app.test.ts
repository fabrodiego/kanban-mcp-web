// Ponta a ponta contra um PostgreSQL real. Roda só com TEST_DB_HOST definido.
// Cria o schema do quadro (kanban_mcp) com as tabelas mínimas que o painel lê.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApp } from './app.js';
import { criarBanco, migrar, type Banco } from './db.js';

const ATIVO = Boolean(process.env.TEST_DB_HOST);
const SENHA = 'Senha-Muito-Forte-123';

describe.skipIf(!ATIVO)('kanban-mcp-web de ponta a ponta', () => {
  let banco: Banco;
  let servidor: Server;
  let base: string;

  beforeAll(async () => {
    banco = criarBanco({
      host: process.env.TEST_DB_HOST!,
      port: Number(process.env.TEST_DB_PORT ?? 5432),
      database: process.env.TEST_DB_NAME ?? 'kanban_mcp_web_teste',
      user: process.env.TEST_DB_USER ?? 'postgres',
      password: process.env.TEST_DB_PASSWORD ?? '',
      schema: 'kanban_mcp_web',
      schemaQuadro: 'kanban_mcp',
    });
    await banco.query(`
      DROP SCHEMA IF EXISTS kanban_mcp_web CASCADE; CREATE SCHEMA kanban_mcp_web;
      DROP SCHEMA IF EXISTS kanban_mcp CASCADE; CREATE SCHEMA kanban_mcp;
      CREATE TABLE kanban_mcp.usuario (id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, nome TEXT NOT NULL,
        senha_hash TEXT NOT NULL, ativo BOOLEAN NOT NULL DEFAULT TRUE);
      CREATE TABLE kanban_mcp.card (id SERIAL PRIMARY KEY, projeto TEXT NOT NULL, titulo TEXT NOT NULL, objetivo TEXT NOT NULL,
        contexto TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, responsavel_id INT NOT NULL, repo TEXT, branch TEXT, pr_url TEXT,
        arquivos TEXT[] NOT NULL DEFAULT '{}', nota TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE kanban_mcp.evento (id BIGSERIAL PRIMARY KEY, card_id INT NOT NULL, usuario_id INT NOT NULL, tipo TEXT NOT NULL,
        de_status TEXT, para_status TEXT, nota TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT now());`);
    await migrar(banco);
    const h = await hash(SENHA);
    await banco.query(
      `INSERT INTO kanban_mcp.usuario (email, nome, senha_hash, ativo) VALUES
         ('ana@exemplo.com', 'Ana', $1, TRUE), ('beto@exemplo.com', 'Beto', $1, TRUE), ('caio@exemplo.com', 'Caio', $1, FALSE)`,
      [h],
    );
    await banco.query(`
      INSERT INTO kanban_mcp.card (projeto, titulo, objetivo, status, responsavel_id, repo, arquivos, atualizado_em) VALUES
        ('demo', 'Documentar a API', 'Expor /docs', 'em_andamento', 1, 'fulano/demo-api', '{src/docs}', now()),
        ('demo', 'Card antigo', 'x', 'concluido', 2, NULL, '{}', now() - interval '60 days'),
        ('demo', 'Publicar front', 'y', 'impedido_publicacao', 2, NULL, '{}', now()),
        ('segredo', 'Projeto que a Ana não vê', 'z', 'backlog', 2, NULL, '{}', now());
      INSERT INTO kanban_mcp.evento (card_id, usuario_id, tipo, para_status) VALUES (1, 1, 'criado', 'em_andamento');
      INSERT INTO kanban_mcp_web.acesso (usuario_id, projeto) VALUES (1, 'demo'), (2, 'demo'), (2, 'segredo');`);
    servidor = await new Promise<Server>((ok) => {
      const s = criarApp({
        banco,
        schemaQuadro: 'kanban_mcp',
        sessionSecret: 'x'.repeat(40),
        publicUrl: new URL('http://localhost'),
      }).listen(0, () => ok(s));
    });
    base = `http://localhost:${(servidor.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((ok) => servidor?.close(ok));
    await banco?.end();
  });

  const login = (email: string, senha: string, tipo = 'application/json') =>
    fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': tipo }, body: JSON.stringify({ email, senha }) });

  async function entrar(email: string): Promise<string> {
    const res = await login(email, SENHA);
    expect(res.status).toBe(204);
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    return cookie.split(';')[0]!;
  }

  const get = (caminho: string, cookie?: string) => fetch(`${base}${caminho}`, { headers: cookie ? { cookie } : {} });

  it('sem sessão a API responde 401', async () => {
    expect((await get('/api/eu')).status).toBe(401);
    expect((await get('/api/projetos/demo/cards')).status).toBe(401);
  });

  it('login aceita só JSON', async () => {
    expect((await login('ana@exemplo.com', SENHA, 'application/x-www-form-urlencoded')).status).toBe(415);
  });

  it('mesma mensagem para senha errada e e-mail inexistente; usuário inativo não entra', async () => {
    const r1 = await login('ana@exemplo.com', 'Senha-Errada-1234567');
    const r2 = await login('ninguem@exemplo.com', 'Senha-Errada-1234567');
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect((await r1.json()).erro).toBe((await r2.json()).erro);
    expect((await login('caio@exemplo.com', SENHA)).status).toBe(401);
  });

  it('mostra só os projetos com acesso e só os cards deles', async () => {
    const ana = await entrar('ana@exemplo.com');
    const eu = await (await get('/api/eu', ana)).json();
    expect(eu).toEqual({ nome: 'Ana', email: 'ana@exemplo.com', projetos: ['demo'] });

    const cards = (await (await get('/api/projetos/demo/cards', ana)).json()) as { titulo: string }[];
    expect(cards.map((c) => c.titulo).sort()).toEqual(['Documentar a API', 'Publicar front']); // concluído antigo fica de fora

    expect((await get('/api/projetos/segredo/cards', ana)).status).toBe(404);
    expect((await get('/api/cards/4', ana)).status).toBe(404);

    const detalhe = await (await get('/api/cards/1', ana)).json();
    expect(detalhe.card.responsavel).toBe('Ana');
    expect(detalhe.historico).toHaveLength(1);
  });

  it('sair invalida a sessão', async () => {
    const beto = await entrar('beto@exemplo.com');
    expect((await get('/api/eu', beto)).status).toBe(200);
    const r = await fetch(`${base}/api/sair`, { method: 'POST', headers: { cookie: beto, 'content-type': 'application/json' }, body: '{}' });
    expect(r.status).toBe(204);
    expect((await get('/api/eu', beto)).status).toBe(401);
  });

  it('5 erros seguidos bloqueiam, mesmo com a senha certa depois', async () => {
    for (let i = 0; i < 5; i++) expect((await login('beto@exemplo.com', 'Senha-Errada-1234567')).status).toBe(401);
    expect((await login('beto@exemplo.com', SENHA)).status).toBe(401);
    await banco.query("UPDATE kanban_mcp_web.tentativa SET bloqueado_ate = NULL WHERE email = 'beto@exemplo.com'");
    expect((await login('beto@exemplo.com', SENHA)).status).toBe(204);
  });

  it('cabeçalhos de segurança', async () => {
    const r = await get('/healthz');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });
});
