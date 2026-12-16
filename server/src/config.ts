function obrigatoria(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Variável de ambiente ${nome} não definida`);
  return valor;
}

const IDENTIFICADOR = /^[a-z_][a-z0-9_]*$/;
function schema(nome: string, padrao: string): string {
  const valor = process.env[nome] ?? padrao;
  if (!IDENTIFICADOR.test(valor)) throw new Error(`${nome} inválido: ${valor}`);
  return valor;
}

export interface ConfigBanco {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  /** Schema do painel (acessos, sessões, tentativas). */
  schema: string;
  /** Schema do quadro, só leitura (card, evento, usuario). */
  schemaQuadro: string;
}

export interface Config {
  porta: number;
  publicUrl: URL;
  sessionSecret: string;
  db: ConfigBanco;
}

export function lerConfigBanco(): ConfigBanco {
  return {
    host: obrigatoria('DB_HOST'),
    port: Number(process.env.DB_PORT ?? 5432),
    database: obrigatoria('DB_NAME'),
    user: obrigatoria('DB_USER'),
    password: obrigatoria('DB_PASSWORD'),
    schema: schema('DB_SCHEMA', 'kanban_mcp_web'),
    schemaQuadro: schema('DB_SCHEMA_QUADRO', 'kanban_mcp'),
  };
}

export function lerConfig(): Config {
  const sessionSecret = obrigatoria('SESSION_SECRET');
  if (sessionSecret.length < 32) throw new Error('SESSION_SECRET precisa de pelo menos 32 caracteres');
  return {
    porta: Number(process.env.PORT ?? 8080),
    publicUrl: new URL(obrigatoria('PUBLIC_URL')),
    sessionSecret,
    db: lerConfigBanco(),
  };
}
