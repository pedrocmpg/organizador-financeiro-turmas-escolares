// PUT /api/config {visibilidade: "login" | "publico"} -> admin chooses who can see the ledger.
import { json, corpo, falha, exigir } from "../../lib/util.js";

export async function onRequestPut(ctx) {
  exigir(ctx, "admin");
  const b = await corpo(ctx.request, 500);
  if (!["login", "publico"].includes(b.visibilidade)) falha(400, "Opção inválida.");
  await ctx.env.DB.prepare(
    "INSERT INTO config (chave, valor) VALUES ('visibilidade', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
  ).bind(b.visibilidade).run();
  return json({ ok: true });
}
