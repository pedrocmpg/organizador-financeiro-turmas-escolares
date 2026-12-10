// POST /api/configurar -> creates the first admin. Only works while there are no users,
// and needs the setup key (the ADMIN_PASSWORD secret of the Pages project).
import { json, corpo, falha } from "../../lib/util.js";
import {
  hashSenha, iguais, sha256, validarSenha, validarUsuario, validarNome,
  criarSessao, ip, checarTentativas, registrarFalha,
} from "../../lib/seguranca.js";

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  const b = await corpo(request, 4000);
  const chaveIp = "cfg:" + ip(request);

  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios").first();
  if (n.n > 0) falha(409, "O administrador já foi criado. Entre com seu usuário.");
  if (!env.ADMIN_PASSWORD) falha(500, "Defina o secret ADMIN_PASSWORD no projeto do Cloudflare pra liberar a configuração.");
  if (!(await checarTentativas(env, [chaveIp], [5]))) falha(429, "Muitas tentativas erradas. Espere 15 minutos.");

  const certa = iguais(await sha256(String(b.chave || "")), await sha256(env.ADMIN_PASSWORD));
  if (!certa) {
    await registrarFalha(env, [chaveIp]);
    falha(401, "Chave de configuração incorreta.");
  }

  const [nome, eNome] = validarNome(b.nome);
  if (eNome) falha(400, eNome);
  const [usuario, eUsuario] = validarUsuario(b.usuario);
  if (eUsuario) falha(400, eUsuario);
  const eSenha = validarSenha(b.senha);
  if (eSenha) falha(400, eSenha);

  // Só insere se ainda não existir nenhum usuário (evita dois admins em pedidos simultâneos).
  const r = await env.DB.prepare(
    `INSERT INTO usuarios (usuario, nome, senha, papel, ativo, criado_em)
     SELECT ?, ?, ?, 'admin', 1, ? WHERE NOT EXISTS (SELECT 1 FROM usuarios)`
  ).bind(usuario, nome, await hashSenha(b.senha), Date.now()).run();
  if (!r.meta.changes) falha(409, "O administrador já foi criado. Entre com seu usuário.");

  ctx.data.cookie = await criarSessao(env, r.meta.last_row_id);
  return json({ ok: true });
}
