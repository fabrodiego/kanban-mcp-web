export const STATUS = [
  'backlog',
  'em_andamento',
  'impedido_publicacao',
  'impedido_bloqueio',
  'concluido',
  'cancelado',
] as const;
export type Status = (typeof STATUS)[number];

export const ROTULO: Record<Status, string> = {
  backlog: 'Backlog',
  em_andamento: 'Em andamento',
  impedido_publicacao: 'Impedido · falta publicação',
  impedido_bloqueio: 'Impedido · bloqueio',
  concluido: 'Concluído',
  cancelado: 'Cancelado',
};

export interface Eu {
  nome: string;
  email: string;
  projetos: string[];
}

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

/** "gap-radar" vira "Gap-Radar". */
export function nomeProjeto(projeto: string): string {
  return projeto
    .split('-')
    .map((p) => (p ? p[0]!.toUpperCase() + p.slice(1) : p))
    .join('-');
}

/** "há 5 min", "há 2 h", "há 3 dias". */
export function haQuanto(iso: string, agora = Date.now()): string {
  const s = Math.max(0, Math.round((agora - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'agora';
  const m = Math.round(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'há 1 dia' : `há ${d} dias`;
}

export function dataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}
