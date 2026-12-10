// Runs before every /api route: turns errors into JSON, blocks cross-site writes,
// loads the logged-in user from the session cookie and adds security headers.
import { json, ErroHttp } from "../../lib/util.js";
import { usuarioDaSessao } from "../../lib/seguranca.js";

const LEITURA = new Set(["GET", "HEAD"]);

async function tratarErros(ctx) {
  try {
    return await ctx.next();
  } catch (e) {
    if (e instanceof ErroHttp) return cabecalhos(json({ error: e.message }, e.status));
    console.error(e);
    return cabecalhos(json({ error: "Erro interno no servidor." }, 500));
  }
}

function cabecalhos(res) {
  const r = new Response(res.body, res);
  r.headers.set("cache-control", "no-store");
  r.headers.set("x-content-type-options", "nosniff");
  r.headers.set("referrer-policy", "no-referrer");
  return r;
}

async function sessao(ctx) {
  const { request, env } = ctx;
  if (!env.DB) return cabecalhos(json({ error: "Banco D1 não configurado: confira o binding DB no wrangler.toml." }, 500));

  // Writes only from this site's own pages (blocks CSRF along with SameSite=Strict).
  if (!LEITURA.has(request.method)) {
    const origem = request.headers.get("origin");
    let mesmo = false;
    try { mesmo = !!origem && new URL(origem).host === new URL(request.url).host; } catch {}
    if (!mesmo) return cabecalhos(json({ error: "Origem não permitida." }, 403));
  }

  ctx.data.sessao = await usuarioDaSessao(request, env);
  const res = cabecalhos(await ctx.next());
  const cookie = ctx.data.cookie || ctx.data.sessao?.renovar;
  if (cookie) res.headers.append("set-cookie", cookie);
  return res;
}

export const onRequest = [tratarErros, sessao];
