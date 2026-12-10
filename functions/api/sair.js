// POST /api/sair -> ends the current session.
import { json } from "../../lib/util.js";
import { cookieApagar } from "../../lib/seguranca.js";

export async function onRequestPost(ctx) {
  const s = ctx.data.sessao;
  if (s) await ctx.env.DB.prepare("DELETE FROM sessoes WHERE token_hash = ?").bind(s.tokenHash).run();
  ctx.data.sessao = null;
  ctx.data.cookie = cookieApagar();
  return json({ ok: true });
}
