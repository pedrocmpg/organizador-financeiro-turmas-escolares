// Helpers shared by the Pages Functions (lives outside /functions so it is not a route).

export class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

export function falha(status, mensagem) {
  throw new ErroHttp(status, mensagem);
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

// Reads a JSON body, refusing other content types and oversized bodies.
export async function corpo(request, max = 600_000) {
  const tipo = request.headers.get("content-type") || "";
  if (!tipo.includes("application/json")) falha(415, "Envie os dados como JSON.");
  const texto = await request.text();
  if (texto.length > max) falha(413, "Dados grandes demais.");
  try {
    return JSON.parse(texto);
  } catch {
    falha(400, "JSON inválido.");
  }
}

const NIVEL = { leitor: 0, editor: 1, admin: 2 };

// Throws 401/403 unless the logged-in user has at least `papel`.
export function exigir(ctx, papel) {
  const u = ctx.data.sessao;
  if (!u) falha(401, "Entre com seu usuário.");
  if (NIVEL[u.papel] < NIVEL[papel]) falha(403, "Seu usuário não tem permissão pra isso.");
  return u;
}

export async function visibilidade(env) {
  const r = await env.DB.prepare("SELECT valor FROM config WHERE chave = 'visibilidade'").first();
  return r ? r.valor : "login";
}

export async function versaoAtual(env) {
  return env.DB.prepare("SELECT id, estado FROM versoes ORDER BY id DESC LIMIT 1").first();
}
