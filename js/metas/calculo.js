// Cálculos das metas a partir da cópia da planilha "Renovações e Metas - Supera". Puro (sem tela): usado pelas telas
// e pelos testes em Node. Meses são índices absolutos: ano × 12 + mês (0 a 11). Regras da planilha (documento
// "Funcionamento", lido em 10/12/2026) e decisões da Supera:
// - Meta líquida de cada apólice prevista = prêmio pago × (1 + incremento) ÷ (1 + IOF da categoria), no mês do vencimento.
// - Realizado no período das metas = prêmio realizado das previstas casadas (no mês da meta) + vendas fora da lista
//   (lançamentos NOVO/RENOVAÇÃO que não casaram, pelo PRODUTOR, no mês do lançamento). Fora do período das metas,
//   o realizado é a soma dos lançamentos do produtor no mês. Lançamento sem categoria é ignorado, como na planilha.
// - Taxa de renovação = renovadas ÷ previstas. "Cliente lançado em outro mês" conta como renovada (decisão de 10/12/2026),
//   sem somar prêmio de novo (o lançamento já entra como venda fora da lista).
// - Frota (decisão da Supera em 23/12/2026): conta por apólice, não por veículo. Os veículos extras da apólice vêm da
//   planilha marcados "ITEM DA MESMA APÓLICE" (principal = false), com prêmio zero e sempre "Pendente" (a ALIMENTAÇÃO
//   traz um lançamento só, casado com a linha principal). Eles somam na meta em reais (valor integral), mas não contam
//   como renovação prevista, renovada ou pendente; na Carteira aparece uma linha por apólice, com o número de veículos.
// - Comissão: pelo mês do lançamento, com a regra de repasse do produto; ajustada pela meta do mês.
// - Renda extra: vendas novas do trimestre por produto (Moto não conta) × meta geral do trimestre.
import { REGRAS_PADRAO, produtoDoManual, comissaoVenda, ajuste, valorBase } from "./regras.js?v=1.15.2";

export const NOME_MES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const MES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const idxDe = (s) => { const [a, m] = String(s).slice(0, 7).split("-").map(Number); return a * 12 + (m - 1); };
export const idxDaData = (d) => d.getFullYear() * 12 + d.getMonth();
export const anoDe = (k) => Math.floor(k / 12);
export const rotMes = (k) => `${MES_ABREV[k % 12]}/${anoDe(k)}`;
export const nomeMes = (k) => NOME_MES[k % 12];
export const trimestreDe = (k) => Math.floor(k / 3);
export const mesesDoTrimestre = (t) => [t * 3, t * 3 + 1, t * 3 + 2];
export const rotTrimestre = (t) => `${(t % 4) + 1}º trimestre`;
const soma = (lista, f) => lista.reduce((s, x) => s + (f ? f(x) : x), 0);

/** Dias úteis (segunda a sexta) de um mês; feriados não são descontados. */
export function diasUteis(k) {
  const ano = anoDe(k), mes = k % 12, fim = new Date(ano, mes + 1, 0).getDate();
  let n = 0;
  for (let d = 1; d <= fim; d++) { const s = new Date(ano, mes, d).getDay(); if (s !== 0 && s !== 6) n++; }
  return n;
}
/** Dias úteis do mês já passados (antes de hoje). */
export function diasUteisPassados(hoje) {
  let n = 0;
  for (let d = 1; d < hoje.getDate(); d++) { const s = new Date(hoje.getFullYear(), hoje.getMonth(), d).getDay(); if (s !== 0 && s !== 6) n++; }
  return n;
}

/** Grupo e situação de uma renovação prevista, como aparecem na Carteira. */
export function situacaoPrevista(p, hoje, hojeIdx, tolerancia) {
  const st = String(p.status || "");
  if (st === "Renovada") return "Renovada";
  // "Cliente lançado em outro mês" conta como renovação (decisão de 10/12/2026), mas só quando o mês de vencimento já
  // chegou: antes disso o lançamento é de outro seguro do cliente e a apólice continua a renovar.
  if (st.startsWith("Pendente (cliente") && idxDe(p.mes_meta) <= hojeIdx) return "Renovada";
  if (st.startsWith("Novo")) return "Venda nova";
  const fim = p.fim_vigencia ? new Date(p.fim_vigencia + "T12:00:00") : null;
  if (fim && fim >= new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) return "A renovar";
  if (!fim && idxDe(p.mes_meta) >= hojeIdx) return "A renovar";
  return hojeIdx - idxDe(p.mes_meta) > tolerancia ? "Não renovada" : "Vencida, ainda no prazo";
}
export const GRUPO_DA_SITUACAO = { "Renovada": "Fechado", "Venda nova": "Fechado", "Não renovada": "Não renovado", "A renovar": "A renovar", "Vencida, ainda no prazo": "A renovar" };

/**
 * Monta o modelo de cálculo. dados: { colaboradores, categorias, previstas, lancamentos, parametros }, como nas tabelas
 * metas_* do Supabase. colaboradores podem trazer nome_exibicao (nome do usuário ligado no sistema).
 */
export function montarModelo(dados, { hoje = new Date(), regras = REGRAS_PADRAO } = {}) {
  const colaboradores = (dados.colaboradores || []).map((c) => ({ ...c, incremento: +c.incremento || 0, nome: c.nome_exibicao || c.aba || c.nome_planilha }));
  const iof = Object.fromEntries((dados.categorias || []).map((c) => [c.categoria, +c.iof || 0]));
  const parametros = dados.parametros || {};
  const tolerancia = parametros.tolerancia ?? 1;
  const inicioMetas = parametros.mes_inicial ? idxDe(parametros.mes_inicial) : null;
  const naJanela = (k) => inicioMetas != null && k >= inicioMetas && k <= inicioMetas + 11;
  // O sistema vale a partir do mês inicial das metas (jan/2027, decisão da Supera em 10/12/2026): antes dele, tudo em branco.
  // O histórico do simulador é a única exceção (sugere números a partir das vendas dos últimos 12 meses).
  const visivel = (k) => inicioMetas == null || k >= inicioMetas;
  const hojeIdx = idxDaData(hoje);

  const porNome = new Map(colaboradores.map((c) => [c.nome_planilha, c]));
  const previstasDe = new Map(colaboradores.map((c) => [c.nome_planilha, []]));
  for (const p of dados.previstas || []) {
    const lista = previstasDe.get(p.responsavel); if (!lista) continue;
    lista.push({ ...p, k: idxDe(p.mes_meta), premio_pago: +p.premio_pago || 0, premio_realizado: +p.premio_realizado || 0 });
  }
  const lancamentosDe = new Map(colaboradores.map((c) => [c.produtor, []]));
  for (const l of dados.lancamentos || []) {
    const lista = lancamentosDe.get(l.produtor); if (!lista) continue;
    lista.push({ ...l, k: idxDe(l.mes), premio: +l.premio || 0, pct_comissao: +l.pct_comissao || 0 });
  }
  // Frota: quantos veículos cada apólice tem (linha principal + itens da mesma apólice)
  const veiculos = new Map();
  for (const lista of previstasDe.values()) for (const p of lista) if (p.apolice) { const ch = p.responsavel + "|" + p.apolice; veiculos.set(ch, (veiculos.get(ch) || 0) + 1); }
  for (const lista of previstasDe.values()) for (const p of lista) p.veiculos = (p.apolice && veiculos.get(p.responsavel + "|" + p.apolice)) || 1;
  const prevs = (c) => previstasDe.get(c.nome_planilha) || [];
  /** Renovações previstas contadas por apólice (sem os itens extras de frota). */
  const apolicesPrevistas = (c) => prevs(c).filter((p) => p.principal !== false);
  const lancs = (c) => lancamentosDe.get(c.produtor) || [];
  const metaDaPrevista = (p, c) => (p.premio_pago * (1 + c.incremento)) / (1 + (iof[p.categoria] ?? 0));
  const liquidoPrevisto = (p) => p.premio_pago / (1 + (iof[p.categoria] ?? 0));

  // ---------- Mês de uma colaboradora ----------
  const cacheMes = new Map();
  function mes(c, k) {
    const ch = c.nome_planilha + "|" + k;
    if (cacheMes.has(ch)) return cacheMes.get(ch);
    const r = { k, meta: 0, realizado: 0, metaCat: {}, realCat: {}, previstas: 0, renovadas: 0, novo: 0, pendentes: 0,
      naoRenovadas: 0, vencidasNoPrazo: 0, aRenovar: 0, premioPrevisto: 0 };
    const somaCat = (o, cat, v) => { o[cat] = (o[cat] || 0) + v; };
    if (!visivel(k)) { cacheMes.set(ch, r); return r; }
    for (const p of prevs(c)) {
      if (p.k !== k) continue;
      const m = metaDaPrevista(p, c);
      r.meta += m; somaCat(r.metaCat, p.categoria, m);
      r.premioPrevisto += liquidoPrevisto(p);
      if (p.principal === false) continue; // item extra de frota: só o valor; a apólice conta uma vez (linha principal)
      r.previstas++;
      const s = situacaoPrevista(p, hoje, hojeIdx, tolerancia);
      if (s === "Renovada") r.renovadas++;
      else if (s === "Venda nova") r.novo++;
      else { r.pendentes++; if (s === "Não renovada") r.naoRenovadas++; else if (s === "Vencida, ainda no prazo") r.vencidasNoPrazo++; else r.aRenovar++; }
      if (p.principal !== false && p.premio_realizado) { r.realizado += p.premio_realizado; somaCat(r.realCat, p.categoria, p.premio_realizado); }
    }
    const janela = naJanela(k);
    for (const l of lancs(c)) {
      if (l.k !== k || !l.categoria) continue;
      if (janela && l.na_conferencia !== false) continue; // casados já contam pela renovação prevista
      r.realizado += l.premio; somaCat(r.realCat, l.categoria, l.premio);
    }
    cacheMes.set(ch, r);
    return r;
  }

  /** Soma de vários meses (trimestre, ano). */
  function periodo(c, ks) {
    const ms = ks.map((k) => mes(c, k)), r = { ks, meta: 0, realizado: 0, metaCat: {}, realCat: {}, previstas: 0, renovadas: 0,
      novo: 0, pendentes: 0, naoRenovadas: 0, vencidasNoPrazo: 0, aRenovar: 0, premioPrevisto: 0 };
    for (const m of ms) {
      for (const f of ["meta", "realizado", "previstas", "renovadas", "novo", "pendentes", "naoRenovadas", "vencidasNoPrazo", "aRenovar", "premioPrevisto"]) r[f] += m[f];
      for (const [cat, v] of Object.entries(m.metaCat)) r.metaCat[cat] = (r.metaCat[cat] || 0) + v;
      for (const [cat, v] of Object.entries(m.realCat)) r.realCat[cat] = (r.realCat[cat] || 0) + v;
    }
    r.atingimento = r.meta > 0 ? (r.realizado / r.meta) * 100 : null;
    r.taxaRenovacao = r.previstas > 0 ? (r.renovadas / r.previstas) * 100 : null;
    return r;
  }

  /** Comissões das vendas lançadas nos meses (antes do ajuste), por produto e tipo. */
  function comissoes(c, ks) {
    const r = { nova: 0, renov: 0, semRegra: 0, porProduto: {}, vendasNovas: {} };
    for (const l of lancs(c)) {
      if (!ks.includes(l.k) || !visivel(l.k)) continue;
      const prod = produtoDoManual(l.produto), tipo = l.tipo === "NOVO" ? "nova" : "renov";
      if (!prod) { r.semRegra += l.premio; continue; }
      const v = comissaoVenda(regras, prod, tipo, l.premio, l.pct_comissao * 100);
      r[tipo] += v;
      const pp = (r.porProduto[prod] ||= { nova: 0, renov: 0, qtdNova: 0, qtdRenov: 0 });
      pp[tipo] += v; pp[tipo === "nova" ? "qtdNova" : "qtdRenov"]++;
      if (tipo === "nova") r.vendasNovas[prod] = (r.vendasNovas[prod] || 0) + 1;
    }
    return r;
  }

  /** Comissão de um mês já ajustada pela meta do próprio mês. */
  function comissaoDoMes(c, k) {
    const m = mes(c, k), com = comissoes(c, [k]), ating = m.meta > 0 ? (m.realizado / m.meta) * 100 : null;
    const fator = ating == null ? 1 : ajuste(regras, ating);
    return { ...com, bruto: com.nova + com.renov, atingimento: ating, fator, ajustada: (com.nova + com.renov) * fator };
  }

  /** Renda extra do trimestre t: valor-base por produto (Moto não conta) × meta geral do trimestre. */
  function rendaExtra(c, t) {
    const ks = mesesDoTrimestre(t), p = periodo(c, ks), com = comissoes(c, ks);
    const fator = p.atingimento == null ? 1 : ajuste(regras, p.atingimento);
    const produtos = Object.keys(regras.extraInicio).map((prod) => {
      const n = com.vendasNovas[prod] || 0, base = valorBase(regras, prod, n);
      return { prod, n, base, valor: base * fator };
    });
    return { t, atingimento: p.atingimento, fator, produtos, total: soma(produtos, (x) => x.valor) };
  }

  /** Comissão por real vendido nos últimos 3 meses completos (base das estimativas de meses futuros). Usa o histórico. */
  function comissaoPorReal(c) { return comissaoPorRealPartes(c).total; }
  /** Comissão por real vendido nos últimos 3 meses completos, separada em vendas novas e renovações (somam o total). */
  function comissaoPorRealPartes(c) {
    let premio = 0, nova = 0, renov = 0;
    for (const l of lancs(c)) {
      if (l.k < hojeIdx - 3 || l.k >= hojeIdx) continue;
      const prod = produtoDoManual(l.produto); if (!prod) continue;
      const tipo = l.tipo === "NOVO" ? "nova" : "renov", v = comissaoVenda(regras, prod, tipo, l.premio, l.pct_comissao * 100);
      premio += l.premio; if (tipo === "nova") nova += v; else renov += v;
    }
    return premio > 0 ? { nova: nova / premio, renov: renov / premio, total: (nova + renov) / premio } : { nova: 0, renov: 0, total: 0 };
  }

  /** Histórico dos últimos 12 meses completos, por produto e tipo (média por trimestre). */
  function historico(c, ateK = hojeIdx) {
    const de = ateK - 12, r = {};
    for (const l of lancs(c)) {
      if (l.k < de || l.k >= ateK) continue;
      const prod = produtoDoManual(l.produto); if (!prod) continue;
      const tipo = l.tipo === "NOVO" ? "nova" : "renov";
      const h = ((r[prod] ||= {})[tipo] ||= { qtd: 0, premio: 0, comCorretora: 0, comVendedor: 0, comVendedorN: 0 });
      h.qtd++; h.premio += l.premio; h.comCorretora += l.premio * l.pct_comissao;
      if (l.comissao_vendedor != null) { h.comVendedor += +l.comissao_vendedor || 0; h.comVendedorN += l.premio * l.pct_comissao; }
    }
    for (const prod of Object.keys(r)) for (const tipo of Object.keys(r[prod])) {
      const h = r[prod][tipo];
      r[prod][tipo] = { qtdTrimestre: h.qtd / 4, qtdMes: h.qtd / 12, premioMedio: h.qtd ? h.premio / h.qtd : 0,
        pctCorretora: h.premio ? (h.comCorretora / h.premio) * 100 : 0, pctVendedor: h.comVendedorN ? (h.comVendedor / h.comVendedorN) * 100 : null };
    }
    return r;
  }

  /** Linhas da Carteira: renovações previstas + vendas fora da lista e lançamentos fora do período das metas. */
  function carteira(lista = colaboradores) {
    const linhas = [];
    for (const c of lista) {
      for (const p of apolicesPrevistas(c)) {
        if (!visivel(p.k)) continue;
        const sit = situacaoPrevista(p, hoje, hojeIdx, tolerancia);
        const fim = p.fim_vigencia ? new Date(p.fim_vigencia + "T12:00:00") : null;
        linhas.push({ id: "p" + linhas.length, origem: "prevista", cons: c.nome, colaboradora: c.nome_planilha, cli: p.segurado, apolice: p.apolice,
          cat: p.categoria, desc: [p.descricao || "", p.veiculos > 1 ? `frota com ${p.veiculos} veículos` : ""].filter(Boolean).join(" · "), seg: p.seguradora || "", k: p.k, dia: fim ? fim.getDate() : 1,
          premio: p.premio_realizado || liquidoPrevisto(p), status: sit, grupo: GRUPO_DA_SITUACAO[sit], prevista: true });
      }
      for (const l of lancs(c)) {
        if (l.na_conferencia === true || !visivel(l.k)) continue; // casado: aparece pela renovação prevista
        const sit = l.tipo === "NOVO" ? "Venda nova" : "Renovada";
        linhas.push({ id: "l" + l.linha, origem: "lancamento", cons: c.nome, colaboradora: c.nome_planilha, cli: l.segurado, apolice: "",
          cat: l.categoria || l.produto, desc: l.produto, seg: l.seguradora || "", k: l.k, dia: l.dia || 1,
          premio: l.premio, status: sit, grupo: "Fechado", prevista: false });
      }
    }
    return linhas;
  }

  /** Mês que as telas abrem: hoje, ou o primeiro mês das metas se o sistema ainda não começou. */
  const mesInicial = () => Math.max(hojeIdx, limites().primeiro);
  /** Primeiro e último mês com dados (para a navegação de períodos). */
  function limites() {
    let primeiro = Infinity, ultimo = -Infinity;
    for (const c of colaboradores) {
      for (const l of lancs(c)) { if (l.k < primeiro) primeiro = l.k; if (l.k > ultimo) ultimo = l.k; }
      for (const p of prevs(c)) { if (p.k < primeiro) primeiro = p.k; if (p.k > ultimo) ultimo = p.k; }
    }
    if (inicioMetas != null) return { primeiro: inicioMetas, ultimo: Math.max(ultimo, inicioMetas + 11, hojeIdx) };
    if (!isFinite(primeiro)) { primeiro = hojeIdx; ultimo = hojeIdx; }
    return { primeiro: Math.min(primeiro, hojeIdx), ultimo: Math.max(ultimo, hojeIdx) };
  }

  return { regras, hoje, hojeIdx, tolerancia, inicioMetas, naJanela, colaboradores, porNome, iof, prevs, apolicesPrevistas, lancs,
    visivel, mes, periodo, comissoes, comissaoDoMes, comissaoPorReal, comissaoPorRealPartes, rendaExtra, historico, carteira, limites, mesInicial, metaDaPrevista, liquidoPrevisto };
}
