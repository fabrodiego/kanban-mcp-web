// Entrega do front: arquivos existem de verdade, rota do Angular cai no index.html, arquivo faltando dá 404.
import { mkdtempSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApp } from './app.js';
import type { Banco } from './db.js';

describe('arquivos do front', () => {
  let servidor: Server;
  let base: string;

  beforeAll(async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'kmw-'));
    writeFileSync(join(pasta, 'index.html'), '<!doctype html><title>Kanban MCP</title>');
    writeFileSync(join(pasta, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(join(pasta, 'main-ABCD1234.js'), 'console.log(1)');
    const app = criarApp({
      banco: {} as Banco, // estas rotas não usam o banco
      schemaQuadro: 'kanban_mcp',
      sessionSecret: 'x'.repeat(40),
      publicUrl: new URL('http://localhost'),
      pastaWeb: pasta,
    });
    servidor = await new Promise<Server>((ok) => {
      const s = app.listen(0, () => ok(s));
    });
    base = `http://localhost:${(servidor.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise((ok) => servidor.close(ok)));

  it('entrega o logo como SVG', async () => {
    const r = await fetch(`${base}/logo.svg`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('image/svg+xml');
  });

  it('arquivo com hash tem cache longo; index não', async () => {
    expect((await fetch(`${base}/main-ABCD1234.js`)).headers.get('cache-control')).toContain('immutable');
    expect((await fetch(`${base}/p/gap-radar`)).headers.get('cache-control')).toBe('no-cache');
  });

  it('rota do Angular devolve o index.html', async () => {
    const r = await fetch(`${base}/p/gap-radar`);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('Kanban MCP');
  });

  it('arquivo que não existe dá 404, não a página', async () => {
    expect((await fetch(`${base}/favicon.ico`)).status).toBe(404);
    expect((await fetch(`${base}/nao-existe.svg`)).status).toBe(404);
  });
});
