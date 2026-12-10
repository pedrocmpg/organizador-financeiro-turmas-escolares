// Admin only.
// GET  /api/usuarios -> list
// POST /api/usuarios {nome, usuario, papel, senha} -> create
// PUT  /api/usuarios {id, nome?, papel?, ativo?, senha?} -> edit, (de)activate or reset password
// Users are never deleted (their name stays in the history); they are deactivated instead.
import { json, corpo, falha, exigir } from "../../lib/util.js";
import { hashSenha, validarSenha, validarUsuario, validarNome } from "../../lib/seguranca.js";

const PAPEIS = ["admin", "editor", "leitor"];

export async function onRequestGet(ctx) {
  exigir(ctx, "admin");
  const { results } = await ctx.env.DB.prepare(
    "SELECT id, usuario, nome, papel, ativo, criado_em FROM usuarios ORDER BY ativo DESC, nome COLLATE NOCASE"
  ).all();
  return json({ usuarios: results });
}

export async function onRequestPost(ctx) {
  exigir(ctx, "admin");
  const b = await corpo(ctx.request, 2000);
  const [nome, eNome] = validarNome(b.nome);
  if (eNome) falha(400, eNome);
  const [usuario, eUsuario] = validarUsuario(b.usuario);
  if (eUsuario) falha(400, eUsuario);
  if (!PAPEIS.includes(b.papel)) falha(400, "Papel inválido.");
  const eSenha = validarSenha(b.senha);
  if (eSenha) falha(400, eSenha);
  try {
    await ctx.env.DB.prepare(
      "INSERT INTO usuarios (usuario, nome, senha, papel, ativo, criado_em) VALUES (?, ?, ?, ?, 1, ?)"
    ).bind(usuario, nome, await hashSenha(b.senha), b.papel, Date.now()).run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) falha(409, "Já existe alguém com esse usuário.");
    throw e;
  }
  return json({ ok: true });
}

export async function onRequestPut(ctx) {
  const eu = exigir(ctx, "admin");
  const { env } = ctx;
  const b = await corpo(ctx.request, 2000);
  const alvo = await env.DB.prepare("SELECT id, papel, ativo FROM usuarios WHERE id = ?").bind(Number(b.id) || 0).first();
  if (!alvo) falha(404, "Usuário não encontrado.");

  const papel = b.papel === undefined ? alvo.papel : b.papel;
  const ativo = b.ativo === undefined ? alvo.ativo : b.ativo ? 1 : 0;
  if (!PAPEIS.includes(papel)) falha(400, "Papel inválido.");
  if (alvo.id === eu.id && (papel !== "admin" || !ativo)) {
    falha(400, "Você não pode tirar o seu próprio acesso de administrador.");
  }
  if (alvo.papel === "admin" && alvo.ativo && (papel !== "admin" || !ativo)) {
    const outros = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM usuarios WHERE papel = 'admin' AND ativo = 1 AND id <> ?"
    ).bind(alvo.id).first();
    if (!outros.n) falha(400, "Precisa sobrar pelo menos um administrador ativo.");
  }

  const comandos = [];
  if (b.nome !== undefined) {
    const [nome, e] = validarNome(b.nome);
    if (e) falha(400, e);
    comandos.push(env.DB.prepare("UPDATE usuarios SET nome = ? WHERE id = ?").bind(nome, alvo.id));
  }
  comandos.push(env.DB.prepare("UPDATE usuarios SET papel = ?, ativo = ? WHERE id = ?").bind(papel, ativo, alvo.id));
  if (b.senha) {
    const e = validarSenha(b.senha);
    if (e) falha(400, e);
    comandos.push(env.DB.prepare("UPDATE usuarios SET senha = ? WHERE id = ?").bind(await hashSenha(b.senha), alvo.id));
  }
  // Senha nova ou acesso desativado: derruba as sessões abertas dessa pessoa.
  if ((b.senha || !ativo) && alvo.id !== eu.id) {
    comandos.push(env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = ?").bind(alvo.id));
  }
  await env.DB.batch(comandos);
  return json({ ok: true });
}
