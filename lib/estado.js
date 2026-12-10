// Validates the class ledger sent by the browser and describes what changed between two versions.
import { falha } from "./util.js";

const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const RE_DIA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const RE_ID = /^[A-Za-z0-9_-]{1,24}$/;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function objeto(v, campo) {
  if (!v || typeof v !== "object" || Array.isArray(v)) falha(400, `${campo}: formato inválido.`);
  return v;
}

function texto(v, max, campo, obrigatorio = false) {
  if (v == null) v = "";
  if (typeof v !== "string") falha(400, `${campo}: formato inválido.`);
  v = v.trim();
  if (v.length > max) falha(400, `${campo}: no máximo ${max} caracteres.`);
  if (obrigatorio && !v) falha(400, `${campo} não pode ficar vazio.`);
  return v;
}

function dinheiro(v, campo) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) falha(400, `${campo}: valor inválido.`);
  return Math.round(n * 100) / 100;
}

function lista(v, max, campo) {
  if (v == null) return [];
  if (!Array.isArray(v)) falha(400, `${campo}: formato inválido.`);
  if (v.length > max) falha(400, `${campo}: no máximo ${max} itens.`);
  return v;
}

function mapaMeses(v, campo, aceitaZero) {
  const saida = {};
  if (v == null) return saida;
  objeto(v, campo);
  const chaves = Object.keys(v);
  if (chaves.length > 120) falha(400, `${campo}: meses demais.`);
  for (const k of chaves) {
    if (!RE_MES.test(k)) falha(400, `${campo}: mês inválido.`);
    const n = dinheiro(v[k], campo);
    if (n === 0 && !aceitaZero) continue;
    saida[k] = n;
  }
  return saida;
}

function dia(v, campo) {
  if (typeof v !== "string" || !RE_DIA.test(v)) falha(400, `${campo}: data inválida.`);
  return v;
}

function conferirIds(itens, campo) {
  const vistos = new Set();
  for (const x of itens) {
    if (!RE_ID.test(x.id)) falha(400, `${campo}: identificador inválido.`);
    if (vistos.has(x.id)) falha(400, `${campo}: identificador repetido.`);
    vistos.add(x.id);
  }
}

const movimento = (campo) => (x) => {
  objeto(x, campo);
  const valor = dinheiro(x.valor, campo);
  if (!(valor > 0)) falha(400, `${campo}: o valor precisa ser maior que zero.`);
  return { id: String(x.id), data: dia(x.data, campo), desc: texto(x.desc, 120, campo, true), valor };
};

// Returns a clean copy with only known fields, or throws 400 with a message in Portuguese.
export function limpar(s) {
  objeto(s, "Dados");
  const ini = String(s.ini || "");
  const fim = String(s.fim || "");
  if (!RE_MES.test(ini) || !RE_MES.test(fim) || ini > fim) falha(400, "Primeiro e último mês inválidos.");
  const valor = dinheiro(s.valor, "Mensalidade");
  if (!(valor > 0)) falha(400, "A mensalidade padrão precisa ser maior que zero.");

  const limpo = {
    turma: texto(s.turma, 60, "Nome da turma") || "Turma",
    valor,
    valores: mapaMeses(s.valores, "Valor por mês", true),
    ini,
    fim,
    alunos: lista(s.alunos, 300, "Alunos").map((a) => {
      objeto(a, "Aluno");
      return {
        id: String(a.id),
        nome: texto(a.nome, 80, "Nome do aluno", true),
        obs: texto(a.obs, 500, "Anotação do aluno"),
        pag: mapaMeses(a.pag, "Pagamento", false),
      };
    }),
    entradas: lista(s.entradas, 3000, "Entradas").map(movimento("Entrada")),
    saidas: lista(s.saidas, 3000, "Saídas").map(movimento("Saída")),
    notas: lista(s.notas, 2000, "Anotações").map((n) => {
      objeto(n, "Anotação");
      return { id: String(n.id), data: dia(n.data, "Anotação"), texto: texto(n.texto, 2000, "Anotação", true) };
    }),
  };
  conferirIds(limpo.alunos, "Alunos");
  conferirIds(limpo.entradas, "Entradas");
  conferirIds(limpo.saidas, "Saídas");
  conferirIds(limpo.notas, "Anotações");
  return limpo;
}

const ordenado = (o) => JSON.stringify(Object.keys(o || {}).sort().map((k) => [k, o[k]]));

// True when anything only the admin may change differs.
export function configMudou(a, b) {
  if (!a) return true;
  return a.turma !== b.turma || a.valor !== b.valor || a.ini !== b.ini || a.fim !== b.fim ||
    ordenado(a.valores) !== ordenado(b.valores);
}

const R = (v) => "R$ " + Number(v).toFixed(2).replace(".", ",");
const M = (k) => MESES[Number(k.slice(5)) - 1] + "/" + k.slice(2, 4);
const curto = (t) => (t.length > 60 ? t.slice(0, 57) + "…" : t);
const porId = (arr) => new Map((arr || []).map((x) => [x.id, x]));
const unir = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].sort();

// Human-readable list of what changed from version a to version b.
export function descreverMudancas(a, b) {
  const L = [];
  if (!a) {
    L.push(`Configurou o caixa: ${b.turma}, mensalidade ${R(b.valor)}, de ${M(b.ini)} a ${M(b.fim)}`);
    a = { turma: b.turma, valor: b.valor, valores: {}, ini: b.ini, fim: b.fim, alunos: [], entradas: [], saidas: [], notas: [] };
  }
  if (a.turma !== b.turma) L.push(`Nome da turma: "${a.turma}" → "${b.turma}"`);
  if (a.valor !== b.valor) L.push(`Mensalidade padrão: ${R(a.valor)} → ${R(b.valor)}`);
  if (a.ini !== b.ini || a.fim !== b.fim) L.push(`Período: ${M(a.ini)} a ${M(a.fim)} → ${M(b.ini)} a ${M(b.fim)}`);
  for (const k of unir(a.valores, b.valores)) {
    const va = a.valores?.[k], vb = b.valores?.[k];
    if (va === vb) continue;
    if (vb == null) L.push(`Valor de ${M(k)} voltou pra mensalidade padrão`);
    else L.push(`Valor de ${M(k)}: ${va == null ? "padrão" : va === 0 ? "sem cobrança" : R(va)} → ${vb === 0 ? "sem cobrança" : R(vb)}`);
  }

  const alunosA = porId(a.alunos), alunosB = porId(b.alunos);
  for (const [id, x] of alunosA) {
    if (!alunosB.has(id)) {
      const total = Object.values(x.pag || {}).reduce((s, v) => s + v, 0);
      L.push(`Removeu o aluno ${x.nome}` + (total ? ` (tinha ${R(total)} em pagamentos)` : ""));
    }
  }
  for (const [id, y] of alunosB) {
    const x = alunosA.get(id);
    if (!x) {
      L.push(`Adicionou o aluno ${y.nome}`);
      for (const k of Object.keys(y.pag || {}).sort()) L.push(`Pagamento de ${y.nome} em ${M(k)}: ${R(y.pag[k])}`);
      continue;
    }
    if (x.nome !== y.nome) L.push(`Renomeou o aluno "${x.nome}" → "${y.nome}"`);
    if ((x.obs || "") !== (y.obs || "")) L.push(`Alterou a anotação de ${y.nome}`);
    for (const k of unir(x.pag, y.pag)) {
      const pa = x.pag?.[k], pb = y.pag?.[k];
      if (pa === pb) continue;
      if (pa == null) L.push(`Pagamento de ${y.nome} em ${M(k)}: ${R(pb)}`);
      else if (pb == null) L.push(`Tirou o pagamento de ${y.nome} em ${M(k)} (era ${R(pa)})`);
      else L.push(`Pagamento de ${y.nome} em ${M(k)}: ${R(pa)} → ${R(pb)}`);
    }
  }

  for (const [chave, nome] of [["entradas", "entrada"], ["saidas", "saída"]]) {
    const A = porId(a[chave]), B = porId(b[chave]);
    for (const [id, x] of A) if (!B.has(id)) L.push(`Removeu a ${nome} "${x.desc}" (${R(x.valor)})`);
    for (const [id, y] of B) {
      const x = A.get(id);
      if (!x) L.push(`Lançou ${nome === "entrada" ? "a entrada" : "a saída"} "${y.desc}" (${R(y.valor)})`);
      else if (x.desc !== y.desc || x.valor !== y.valor || x.data !== y.data) {
        L.push(`Alterou a ${nome} "${x.desc}" (${R(x.valor)}) → "${y.desc}" (${R(y.valor)})`);
      }
    }
  }

  const NA = porId(a.notas), NB = porId(b.notas);
  for (const [id, x] of NA) if (!NB.has(id)) L.push(`Apagou a anotação "${curto(x.texto)}"`);
  for (const [id, y] of NB) {
    const x = NA.get(id);
    if (!x) L.push(`Anotou "${curto(y.texto)}"`);
    else if (x.texto !== y.texto) L.push(`Editou a anotação "${curto(y.texto)}"`);
  }

  if (L.length > 200) return [...L.slice(0, 199), `… e mais ${L.length - 199} mudanças`];
  return L;
}
