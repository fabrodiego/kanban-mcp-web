import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { Autenticacao, BLOQUEIO_MIN, MAX_FALHAS, VALIDADE_SESSAO_H, type Usuario } from './auth.js';
import type { Banco } from './db.js';
import { Quadro } from './quadro.js';

const COOKIE = 'kmw_sessao';

interface Opcoes {
  banco: Banco;
  schemaQuadro: string;
  sessionSecret: string;
  publicUrl: URL;
  /** Pasta com o build do Angular (index.html + assets). */
  pastaWeb?: string;
}

/** Usuário da sessão, guardado pelo middleware de autenticação. */
const usuarioDe = (res: Response): Usuario => res.locals.usuario as Usuario;

export function criarApp(op: Opcoes): Express {
  const app = express();
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.disable('x-powered-by');
  const auth = new Autenticacao(op.banco, op.schemaQuadro, op.sessionSecret);
  const quadro = new Quadro(op.banco, op.schemaQuadro);
  const seguro = op.publicUrl.protocol === 'https:';

  app.use((_req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(cookieParser());

  app.get('/healthz', async (_req, res) => {
    try {
      await op.banco.query('SELECT 1');
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'sem banco' });
    }
  });

  const api = express.Router();
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Só aceita JSON: um formulário de outro site não consegue mandar (proteção extra contra CSRF).
  api.use((req, res, next) => {
    if (req.method !== 'GET' && !req.is('application/json')) {
      res.status(415).json({ erro: 'Envie JSON' });
      return;
    }
    next();
  });
  api.use(express.json({ limit: '8kb' }));

  api.post(
    '/login',
    rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }),
    async (req, res, next) => {
      try {
        const email = String(req.body?.email ?? '');
        const senha = String(req.body?.senha ?? '').slice(0, 256);
        const token = await auth.entrar(email, senha);
        if (!token) {
          res.status(401).json({
            erro: `E-mail ou senha inválidos. Depois de ${MAX_FALHAS} erros seguidos, o acesso fica bloqueado por ${BLOQUEIO_MIN} minutos.`,
          });
          return;
        }
        res.cookie(COOKIE, token, {
          httpOnly: true,
          secure: seguro,
          sameSite: 'strict',
          path: '/',
          maxAge: VALIDADE_SESSAO_H * 60 * 60 * 1000,
        });
        res.status(204).end();
      } catch (erro) {
        next(erro);
      }
    },
  );

  api.post('/sair', async (req, res, next) => {
    try {
      await auth.sair(req.cookies?.[COOKIE]);
      res.clearCookie(COOKIE, { path: '/' });
      res.status(204).end();
    } catch (erro) {
      next(erro);
    }
  });

  // Daqui para baixo, só com sessão válida.
  api.use(async (req, res, next) => {
    try {
      const usuario = await auth.usuarioDaSessao(req.cookies?.[COOKIE]);
      if (!usuario) {
        res.status(401).json({ erro: 'Sessão expirada. Entre de novo.' });
        return;
      }
      res.locals.usuario = usuario;
      next();
    } catch (erro) {
      next(erro);
    }
  });

  api.get('/eu', async (_req, res, next) => {
    try {
      const u = usuarioDe(res);
      res.json({ nome: u.nome, email: u.email, projetos: await quadro.projetosDo(u.id) });
    } catch (erro) {
      next(erro);
    }
  });

  api.get('/projetos/:projeto/cards', async (req, res, next) => {
    try {
      const u = usuarioDe(res);
      const projeto = String(req.params.projeto).toLowerCase();
      // Sem acesso responde 404: não confirma nem que o projeto existe.
      if (!(await quadro.podeVer(u.id, projeto))) {
        res.status(404).json({ erro: 'Projeto não encontrado' });
        return;
      }
      res.json(await quadro.cards(projeto));
    } catch (erro) {
      next(erro);
    }
  });

  api.get('/cards/:id', async (req, res, next) => {
    try {
      const u = usuarioDe(res);
      const id = Number(req.params.id);
      const card = Number.isInteger(id) && id > 0 ? await quadro.card(id) : null;
      if (!card || !(await quadro.podeVer(u.id, card.projeto))) {
        res.status(404).json({ erro: 'Card não encontrado' });
        return;
      }
      res.json({ card, historico: await quadro.historico(id) });
    } catch (erro) {
      next(erro);
    }
  });

  api.use((_req, res) => {
    res.status(404).json({ erro: 'Rota não encontrada' });
  });
  app.use('/api', api);

  // Front Angular: arquivos com hash ficam em cache longo; index.html nunca.
  if (op.pastaWeb && existsSync(op.pastaWeb)) {
    const pasta = op.pastaWeb;
    app.use(
      express.static(pasta, {
        index: false,
        setHeaders: (res, caminho) => {
          res.setHeader(
            'Cache-Control',
            /-[0-9A-Z]{8,}\.(js|css)$/.test(caminho) ? 'public, max-age=31536000, immutable' : 'no-cache',
          );
        },
      }),
    );
    // Caminho com extensão (ex.: /logo.svg) que não existe é arquivo faltando: 404, não a página.
    app.get(/^\/(?!api\/).*\.[a-z0-9]+$/i, (_req, res) => {
      res.status(404).type('text/plain').send('Arquivo não encontrado');
    });
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(pasta, 'index.html'));
    });
  }

  app.use((erro: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(erro);
    if (!res.headersSent) res.status(500).json({ erro: 'Erro interno' });
  });
  return app;
}
