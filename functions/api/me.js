// GET /api/me -> who is logged in, whether the first admin still has to be created, and who can view.
import { json, visibilidade } from "../../lib/util.js";

export async function onRequestGet(ctx) {
  const { env } = ctx;
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios").first();
  const u = ctx.data.sessao;
  return json({
    usuario: u ? { nome: u.nome, usuario: u.usuario, papel: u.papel } : null,
    precisaConfigurar: n.n === 0,
    visibilidade: await visibilidade(env),
  });
}
