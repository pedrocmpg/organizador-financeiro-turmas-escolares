// Passwords (PBKDF2), session tokens and the session cookie.

const ITERACOES = 100_000; // máximo que o PBKDF2 do Workers aceita
const enc = new TextEncoder();

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf) => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function pbkdf2(senha, salt, iteracoes) {
  const chave = await crypto.subtle.importKey("raw", enc.encode(senha), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iteracoes }, chave, 256);
}

export function iguais(a, b) {
  a = new Uint8Array(a);
  b = new Uint8Array(b);
  if (a.length !== b.length) return false;
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export async function hashSenha(senha) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const h = await pbkdf2(senha, salt, ITERACOES);
  return `pbkdf2$${ITERACOES}$${b64(salt)}$${b64(h)}`;
}

// Hash usado quando o usuário não existe, pra resposta levar o mesmo tempo.
const FALSO = "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export async function conferirSenha(senha, guardada) {
  const [alg, it, salt, hash] = (guardada || FALSO).split("$");
  if (alg !== "pbkdf2") return false;
  const calc = await pbkdf2(String(senha), deb64(salt), Number(it));
  return iguais(calc, deb64(hash)) && Boolean(guardada);
}

export async function sha256(texto) {
  return crypto.subtle.digest("SHA-256", enc.encode(texto));
}

export async function sha256hex(texto) {
  return [...new Uint8Array(await sha256(texto))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function validarSenha(s) {
  if (typeof s !== "string" || s.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (s.length > 200) return "Senha longa demais.";
  return null;
}

export function validarUsuario(u) {
  u = String(u || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(u)) {
    return [null, "Usuário: de 3 a 32 caracteres, só letras sem acento, números, ponto, hífen ou _."];
  }
  return [u, null];
}

export function validarNome(n) {
  n = String(n || "").trim();
  if (!n || n.length > 60) return [null, "Nome: de 1 a 60 caracteres."];
  return [n, null];
}

export const ip = (request) => request.headers.get("cf-connecting-ip") || "local";

// ---- sessão ----
export const COOKIE = "__Host-caixa_sessao";
export const DURACAO = 14 * 24 * 60 * 60 * 1000; // 14 dias, renovada quando passa da metade

export const cookieSessao = (token) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DURACAO / 1000}`;
export const cookieApagar = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export function lerCookie(request) {
  const c = request.headers.get("cookie") || "";
  for (const parte of c.split(/;\s*/)) {
    const i = parte.indexOf("=");
    if (i > 0 && parte.slice(0, i) === COOKIE) return parte.slice(i + 1);
  }
  return null;
}

export async function criarSessao(env, usuarioId) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const agora = Date.now();
  await env.DB.prepare("INSERT INTO sessoes (token_hash, usuario_id, expira_em, criado_em) VALUES (?, ?, ?, ?)")
    .bind(await sha256hex(token), usuarioId, agora + DURACAO, agora)
    .run();
  return cookieSessao(token);
}

export async function usuarioDaSessao(request, env) {
  const token = lerCookie(request);
  if (!token || token.length > 100) return null;
  const h = await sha256hex(token);
  const r = await env.DB.prepare(
    `SELECT s.expira_em, u.id, u.nome, u.usuario, u.papel, u.ativo
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.token_hash = ?`
  ).bind(h).first();
  if (!r) return null;
  const agora = Date.now();
  if (r.expira_em < agora || !r.ativo) {
    await env.DB.prepare("DELETE FROM sessoes WHERE token_hash = ?").bind(h).run();
    return null;
  }
  let renovar = null;
  if (r.expira_em - agora < DURACAO / 2) {
    await env.DB.prepare("UPDATE sessoes SET expira_em = ? WHERE token_hash = ?").bind(agora + DURACAO, h).run();
    renovar = cookieSessao(token);
  }
  return { id: r.id, nome: r.nome, usuario: r.usuario, papel: r.papel, tokenHash: h, renovar };
}

// ---- limite de tentativas (login e configuração inicial) ----
const JANELA = 15 * 60 * 1000;

export async function checarTentativas(env, chaves, limites) {
  const agora = Date.now();
  await env.DB.prepare("DELETE FROM falhas_login WHERE criado_em < ?").bind(agora - 24 * 60 * 60 * 1000).run();
  for (let i = 0; i < chaves.length; i++) {
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM falhas_login WHERE chave = ? AND criado_em > ?")
      .bind(chaves[i], agora - JANELA)
      .first();
    if (r.n >= limites[i]) return false;
  }
  return true;
}

export async function registrarFalha(env, chaves) {
  const agora = Date.now();
  await env.DB.batch(
    chaves.map((c) => env.DB.prepare("INSERT INTO falhas_login (chave, criado_em) VALUES (?, ?)").bind(c, agora))
  );
  await new Promise((r) => setTimeout(r, 400));
}
