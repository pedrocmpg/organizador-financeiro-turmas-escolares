// POST /api/login -> checks username and password and starts a session (HttpOnly cookie).
// After 5 wrong tries for a username (or 20 from one IP) in 15 minutes, login is blocked for a while.
import { json, corpo, falha } from "../../lib/util.js";
import { conferirSenha, criarSessao, ip, checarTentativas, registrarFalha } from "../../lib/seguranca.js";

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  const b = await corpo(request, 2000);
  const usuario = String(b.usuario || "").trim().toLowerCase().slice(0, 64);
  const chaves = ["u:" + usuario, "ip:" + ip(request)];

  if (!(await checarTentativas(env, chaves, [5, 20]))) {
    falha(429, "Muitas tentativas erradas. Espere 15 minutos e tente de novo.");
  }

  const u = await env.DB.prepare("SELECT id, senha, ativo FROM usuarios WHERE usuario = ?").bind(usuario).first();
  const ok = await conferirSenha(String(b.senha || ""), u && u.senha);
  if (!ok || !u.ativo) {
    await registrarFalha(env, chaves);
    falha(401, "Usuário ou senha incorretos.");
  }

  await env.DB.prepare("DELETE FROM falhas_login WHERE chave = ?").bind(chaves[0]).run();
  ctx.data.cookie = await criarSessao(env, u.id);
  return json({ ok: true });
}
