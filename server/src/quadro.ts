import type { Banco } from './db.js';

export const STATUS = [
  'backlog',
  'em_andamento',
  'impedido_publicacao',
  'impedido_bloqueio',
  'concluido',
  'cancelado',
] as const;
export type Status = (typeof STATUS)[number];

export interface Card {
  id: number;
  projeto: string;
  titulo: string;
  objetivo: string;
  contexto: string;
  status: Status;
  responsavel: string;
  repo: string | null;
  branch: string | null;
  pr_url: string | null;
  arquivos: string[];
  nota: string | null;
  criado_em: string;
  atualizado_em: string;
}

export interface Evento {
  id: number;
  tipo: string;
  de_status: Status | null;
  para_status: Status | null;
  nota: string | null;
  usuario: string;
  criado_em: string;
}

/** Leitura do quadro, sempre filtrada pelos projetos a que o usuário tem acesso. */
export class Quadro {
  constructor(
    private readonly banco: Banco,
    private readonly q: string,
  ) {}

  async projetosDo(usuarioId: number): Promise<string[]> {
    const { rows } = await this.banco.query<{ projeto: string }>(
      'SELECT projeto FROM acesso WHERE usuario_id = $1 ORDER BY projeto',
      [usuarioId],
    );
    return rows.map((r) => r.projeto);
  }

  async podeVer(usuarioId: number, projeto: string): Promise<boolean> {
    const { rowCount } = await this.banco.query('SELECT 1 FROM acesso WHERE usuario_id = $1 AND projeto = $2', [
      usuarioId,
      projeto,
    ]);
    return (rowCount ?? 0) > 0;
  }

  /** Cards do projeto. Concluídos/cancelados só dos últimos `diasFechados` dias. */
  async cards(projeto: string, diasFechados = 14): Promise<Card[]> {
    const { rows } = await this.banco.query<Card>(
      `SELECT c.id, c.projeto, c.titulo, c.objetivo, c.contexto, c.status, u.nome AS responsavel,
              c.repo, c.branch, c.pr_url, c.arquivos, c.nota, c.criado_em, c.atualizado_em
         FROM ${this.q}.card c JOIN ${this.q}.usuario u ON u.id = c.responsavel_id
        WHERE c.projeto = $1
          AND (c.status NOT IN ('concluido', 'cancelado') OR c.atualizado_em > now() - make_interval(days => $2))
        ORDER BY c.atualizado_em DESC
        LIMIT 500`,
      [projeto, diasFechados],
    );
    return rows;
  }

  async card(id: number): Promise<Card | null> {
    const { rows } = await this.banco.query<Card>(
      `SELECT c.id, c.projeto, c.titulo, c.objetivo, c.contexto, c.status, u.nome AS responsavel,
              c.repo, c.branch, c.pr_url, c.arquivos, c.nota, c.criado_em, c.atualizado_em
         FROM ${this.q}.card c JOIN ${this.q}.usuario u ON u.id = c.responsavel_id
        WHERE c.id = $1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async historico(cardId: number): Promise<Evento[]> {
    const { rows } = await this.banco.query<Evento>(
      `SELECT e.id, e.tipo, e.de_status, e.para_status, e.nota, u.nome AS usuario, e.criado_em
         FROM ${this.q}.evento e JOIN ${this.q}.usuario u ON u.id = e.usuario_id
        WHERE e.card_id = $1 ORDER BY e.criado_em, e.id`,
      [cardId],
    );
    return rows;
  }
}
