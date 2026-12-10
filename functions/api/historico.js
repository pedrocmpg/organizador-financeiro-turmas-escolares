// GET /api/historico?antes=N -> list of changes (who, when, what), newest first. Editors and admin.
import { json, exigir } from "../../lib/util.js";

export async function onRequestGet(ctx) {
  exigir(ctx, "editor");
  const url = new URL(ctx.request.url);
  const antes = Math.max(1, Math.min(Number(url.searchParams.get("antes")) || 1e12, 1e12));
  const { results } = await ctx.env.DB.prepare(
    "SELECT id, usuario_nome, resumo, criado_em FROM versoes WHERE id < ? ORDER BY id DESC LIMIT 30"
  ).bind(antes).all();
  const ultima = await ctx.env.DB.prepare("SELECT MAX(id) AS v FROM versoes").first();
  return json({
    atual: ultima.v || 0,
    itens: results.map((r) => ({ v: r.id, quem: r.usuario_nome, quando: r.criado_em, mudancas: JSON.parse(r.resumo) })),
  });
}
