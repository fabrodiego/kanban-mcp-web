// Quem vê qual projeto no painel. Uso:
//   node dist/cli/acesso.js conceder <email> <projeto>
//   node dist/cli/acesso.js revogar <email> <projeto>
//   node dist/cli/acesso.js listar [email]
//   node dist/cli/acesso.js projetos          (projetos que existem no quadro)
import { lerConfigBanco } from '../config.js';
import { criarBanco, migrar, type Banco } from '../db.js';

const cfg = lerConfigBanco();
const Q = cfg.schemaQuadro;

async function idDoUsuario(banco: Banco, email: string): Promise<number> {
  const { rows } = await banco.query<{ id: number }>(`SELECT id FROM ${Q}.usuario WHERE email = lower($1)`, [email.trim()]);
  if (!rows[0]) throw new Error(`Usuário ${email} não existe no quadro (crie pela CLI do kanban-mcp).`);
  return rows[0].id;
}

function projetoValido(p: string | undefined): string {
  const limpo = (p ?? '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(limpo)) throw new Error(`Projeto inválido: "${p ?? ''}" (use o nome do quadro, ex.: gap-radar)`);
  return limpo;
}

async function main() {
  const [comando, a1, a2] = process.argv.slice(2);
  const banco = criarBanco(cfg);
  try {
    await migrar(banco);
    switch (comando) {
      case 'conceder': {
        const id = await idDoUsuario(banco, a1 ?? '');
        const projeto = projetoValido(a2);
        await banco.query('INSERT INTO acesso (usuario_id, projeto) VALUES ($1, $2) ON CONFLICT DO NOTHING', [id, projeto]);
        console.log(`${a1} agora vê o projeto ${projeto}.`);
        break;
      }
      case 'revogar': {
        const id = await idDoUsuario(banco, a1 ?? '');
        const projeto = projetoValido(a2);
        const { rowCount } = await banco.query('DELETE FROM acesso WHERE usuario_id = $1 AND projeto = $2', [id, projeto]);
        console.log(rowCount ? `${a1} não vê mais o projeto ${projeto}.` : `${a1} já não tinha acesso a ${projeto}.`);
        break;
      }
      case 'listar': {
        const { rows } = await banco.query<{ email: string; nome: string; projeto: string }>(
          `SELECT u.email, u.nome, a.projeto FROM acesso a JOIN ${Q}.usuario u ON u.id = a.usuario_id
            WHERE ($1::text IS NULL OR u.email = lower($1)) ORDER BY u.email, a.projeto`,
          [a1 ?? null],
        );
        console.table(rows);
        break;
      }
      case 'projetos': {
        const { rows } = await banco.query(`SELECT projeto, count(*)::int AS cards FROM ${Q}.card GROUP BY projeto ORDER BY projeto`);
        console.table(rows);
        break;
      }
      default:
        console.log('Comandos: conceder <email> <projeto> | revogar <email> <projeto> | listar [email] | projetos');
        process.exitCode = 1;
    }
  } finally {
    await banco.end();
  }
}

main().catch((erro: Error) => {
  console.error(`Erro: ${erro.message}`);
  process.exit(1);
});
