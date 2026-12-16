import { createHmac, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { Banco } from './db.js';

export const MAX_FALHAS = 5;
export const BLOQUEIO_MIN = 15;
export const VALIDADE_SESSAO_H = 12;

export interface Usuario {
  id: number;
  nome: string;
  email: string;
}

// Usado quando o e-mail não existe: a resposta leva o mesmo tempo e não revela quem está cadastrado.
let hashFalso: Promise<string> | undefined;
function hashDeMentira() {
  hashFalso ??= hash('senha-que-nao-existe-Aa1!', { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  return hashFalso;
}

async function conferir(hashGuardado: string, senha: string): Promise<boolean> {
  try {
    return await verify(hashGuardado, senha);
  } catch {
    return false;
  }
}

export class Autenticacao {
  constructor(
    private readonly banco: Banco,
    private readonly quadro: string,
    private readonly segredo: string,
  ) {}

  private hashToken(token: string): string {
    return createHmac('sha256', this.segredo).update(token).digest('hex');
  }

  /**
   * Confere e-mail e senha contra os usuários do quadro (mesmo login do MCP).
   * Devolve o token da sessão nova, ou null.
   */
  async entrar(emailBruto: string, senha: string): Promise<string | null> {
    const email = emailBruto.trim().toLowerCase().slice(0, 254);
    const bloqueio = await this.banco.query('SELECT 1 FROM tentativa WHERE email = $1 AND bloqueado_ate > now()', [email]);
    const { rows } = await this.banco.query<{ id: number; senha_hash: string }>(
      `SELECT id, senha_hash FROM ${this.quadro}.usuario WHERE email = $1 AND ativo`,
      [email],
    );
    const usuario = rows[0];
    if (bloqueio.rowCount) return null;
    const ok = usuario ? await conferir(usuario.senha_hash, senha) : (await conferir(await hashDeMentira(), senha), false);
    if (!ok || !usuario) {
      await this.banco.query(
        `INSERT INTO tentativa (email, falhas) VALUES ($1, 1)
         ON CONFLICT (email) DO UPDATE SET
           falhas = CASE WHEN tentativa.falhas + 1 >= $2 THEN 0 ELSE tentativa.falhas + 1 END,
           bloqueado_ate = CASE WHEN tentativa.falhas + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE tentativa.bloqueado_ate END`,
        [email, MAX_FALHAS, BLOQUEIO_MIN],
      );
      return null;
    }
    await this.banco.query('DELETE FROM tentativa WHERE email = $1', [email]);
    const token = randomBytes(32).toString('base64url');
    await this.banco.query(
      'INSERT INTO sessao (hash, usuario_id, expira_em) VALUES ($1, $2, now() + make_interval(hours => $3))',
      [this.hashToken(token), usuario.id, VALIDADE_SESSAO_H],
    );
    return token;
  }

  /** Usuário da sessão, se ela vale e o usuário continua ativo no quadro. */
  async usuarioDaSessao(token: string | undefined): Promise<Usuario | null> {
    if (!token) return null;
    const { rows } = await this.banco.query<{ usuario_id: number }>(
      'SELECT usuario_id FROM sessao WHERE hash = $1 AND expira_em > now()',
      [this.hashToken(token)],
    );
    if (!rows[0]) return null;
    const u = await this.banco.query<Usuario>(`SELECT id, nome, email FROM ${this.quadro}.usuario WHERE id = $1 AND ativo`, [
      rows[0].usuario_id,
    ]);
    return u.rows[0] ?? null;
  }

  async sair(token: string | undefined): Promise<void> {
    if (token) await this.banco.query('DELETE FROM sessao WHERE hash = $1', [this.hashToken(token)]);
  }

  async limparVencidas(): Promise<void> {
    await this.banco.query('DELETE FROM sessao WHERE expira_em < now()');
    await this.banco.query('DELETE FROM tentativa WHERE bloqueado_ate < now() - interval \'1 day\'');
  }
}
