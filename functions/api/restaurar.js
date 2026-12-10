// POST /api/restaurar {v, atual} -> admin brings back an old version. It becomes a new version,
// so nothing is lost and the restore itself shows up in the history.
import { json, corpo, falha, exigir, versaoAtual } from "../../lib/util.js";
import { descreverMudancas } from "../../lib/estado.js";

export async function onRequestPost(ctx) {
  const u = exigir(ctx, "admin");
  const { env } = ctx;
  const b = await corpo(ctx.request, 1000);
  const alvo = await env.DB.prepare("SELECT id, estado FROM versoes WHERE id = ?").bind(Number(b.v) || 0).first();
  if (!alvo) falha(404, "Essa versão não existe mais.");
  const atual = await versaoAtual(env);
  if (b.atual !== atual.id) return json({ error: "conflict", v: atual.id }, 409);
  if (alvo.id === atual.id) falha(400, "Essa já é a versão atual.");

  const mudancas = [`Restaurou a versão #${alvo.id}`, ...descreverMudancas(JSON.parse(atual.estado), JSON.parse(alvo.estado))];
  try {
    await env.DB.prepare(
      "INSERT INTO versoes (id, estado, usuario_id, usuario_nome, resumo, criado_em) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(atual.id + 1, alvo.estado, u.id, u.nome, JSON.stringify(mudancas), Date.now()).run();
  } catch {
    return json({ error: "conflict", v: atual.id }, 409);
  }
  return json({ v: atual.id + 1 });
}
