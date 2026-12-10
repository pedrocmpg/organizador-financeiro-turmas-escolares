// POST /api/senha -> the logged-in user changes their own password (logs out their other devices).
import { json, corpo, falha, exigir } from "../../lib/util.js";
import { conferirSenha, hashSenha, validarSenha } from "../../lib/seguranca.js";

export async function onRequestPost(ctx) {
  const u = exigir(ctx, "leitor");
  const { env } = ctx;
  const b = await corpo(ctx.request, 2000);
  const atual = await env.DB.prepare("SELECT senha FROM usuarios WHERE id = ?").bind(u.id).first();
  if (!(await conferirSenha(String(b.atual || ""), atual && atual.senha))) falha(401, "A senha atual está errada.");
  const erro = validarSenha(b.nova);
  if (erro) falha(400, erro);
  await env.DB.batch([
    env.DB.prepare("UPDATE usuarios SET senha = ? WHERE id = ?").bind(await hashSenha(b.nova), u.id),
    env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = ? AND token_hash <> ?").bind(u.id, u.tokenHash),
  ]);
  return json({ ok: true });
}
