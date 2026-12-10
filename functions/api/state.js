// GET /api/state -> current ledger (needs login unless the admin made it public)
// PUT /api/state -> saves a new version (editors and admin; only admin can change settings)
import { json, corpo, falha, exigir, visibilidade, versaoAtual } from "../../lib/util.js";
import { limpar, configMudou, descreverMudancas } from "../../lib/estado.js";

const MAX_VERSOES = 2000;

export async function onRequestGet(ctx) {
  if ((await visibilidade(ctx.env)) !== "publico") exigir(ctx, "leitor");
  const atual = await versaoAtual(ctx.env);
  return json({ state: atual ? JSON.parse(atual.estado) : null, v: atual ? atual.id : 0 });
}

export async function onRequestPut(ctx) {
  const u = exigir(ctx, "editor");
  const { env } = ctx;
  const b = await corpo(ctx.request);
  const novo = limpar(b.state);

  const atual = await versaoAtual(env);
  const v = atual ? atual.id : 0;
  if (b.v !== v) return json({ error: "conflict", v }, 409);

  const velho = atual ? JSON.parse(atual.estado) : null;
  if (u.papel !== "admin" && configMudou(velho, novo)) {
    falha(403, velho ? "Só o administrador pode mudar as configurações." : "O administrador precisa configurar o caixa primeiro.");
  }

  const mudancas = descreverMudancas(velho, novo);
  if (!mudancas.length) return json({ v });

  try {
    await env.DB.prepare(
      "INSERT INTO versoes (id, estado, usuario_id, usuario_nome, resumo, criado_em) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(v + 1, JSON.stringify(novo), u.id, u.nome, JSON.stringify(mudancas), Date.now()).run();
  } catch (e) {
    if (String(e).includes("UNIQUE") || String(e).includes("constraint")) return json({ error: "conflict", v }, 409);
    throw e;
  }
  if (v + 1 > MAX_VERSOES) {
    await env.DB.prepare("DELETE FROM versoes WHERE id <= ?").bind(v + 1 - MAX_VERSOES).run();
  }
  return json({ v: v + 1 });
}
