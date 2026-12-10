// Regras do Manual de Comissionamento (versão 1.0) e decisões da Supera de 10/12/2026.
// Puro (sem tela): usado pelas telas de metas e pelos testes em Node (teste/teste_metas.mjs).
//
// Decisões que valem sobre o texto do manual:
// - Comissões de vendas novas e renovações: ajustadas pelo atingimento da meta DO MÊS; pagas mês a mês.
// - Renda extra: valor-base da tabela de cada produto (pelas vendas novas do produto no trimestre) × atingimento
//   da META GERAL de prêmio do TRIMESTRE; paga no fim do trimestre.
// - Abaixo de 70% de atingimento paga-se 50%; de 70% em diante, o próprio % (sem teto).
// - Moto usa a tabela de repasse de Auto, mas NÃO conta para a renda extra (só para a meta de prêmio).
// - Consórcio está fora do sistema por enquanto.

export const REGRAS_PADRAO = {
  versao: "Manual de Comissionamento 1.0",
  piso: 70,                 // % de atingimento
  abaixoDoPiso: 0.5,        // fração paga abaixo do piso
  // Limite superior de cada faixa da comissão da corretora (%).
  faixas: [15.5, 20, 25, 30, 35, 40, 50, Infinity],
  nomesFaixa: ["até 15,50%", "15,51% a 20%", "20,01% a 25%", "25,01% a 30%", "30,01% a 35%", "35,01% a 40%", "40,01% a 50%", "acima de 50%"],
  // Repasse ao consultor (% da comissão da corretora), por faixa.
  repasse: {
    nova: { auto: [6.2, 8, 14, 16, 18, 20, 22, 22], resid: [15, 16, 17, 18, 19, 20, 21, 22] },
    renov: { auto: [3.6, 4.5, 7.5, 8.5, 9.5, 10.5, 11.5, 11.5], resid: [8, 9, 10, 11, 12, 13, 14, 15] },
    fixo: { vida: 50, saude: 30, financ: 20 },
  },
  // Qual tabela cada produto usa.
  tabela: { auto: "auto", moto: "auto", resid: "resid", empres: "resid" },
  // Renda extra: valor-base pelas vendas novas no trimestre (3–5, 6–8, 9–14, 15–20; depois sobe de 5 em 5 até 100).
  extraInicio: { auto: [0, 60, 120, 220], resid: [30, 40, 80, 120], empres: [120, 120, 240, 360], vida: [50, 50, 100, 150], saude: [50, 50, 100, 150] },
  extraPasso: { auto: 50, resid: 40, empres: 120, vida: 50, saude: 50 },
  minimo: { auto: 6, resid: 3, empres: 3, vida: 3, saude: 3 },
  // Taxa de renovação: vermelho abaixo de 75%, amarelo de 75% a 89,99%, verde a partir de 90%.
  renovacao: { amarelo: 75, verde: 90 },
  // Regra anterior (aba Decisão da Calculadora Base), só para a comparação do simulador:
  // renda extra MENSAL por número de vendas novas no mês (1–4, 5–7, 8–9, 10–14, 15–19, 20+).
  extraMensalAntiga: {
    faixas: [4, 7, 9, 14, 19, Infinity],
    auto: [0, 0, 0, 120, 200, 350], resid: [0, 50, 70, 100, 130, 350], empres: [0, 150, 220, 400, 500, 750],
    vida: [0, 0, 0, 300, 400, 500], saude: [0, 0, 0, 300, 400, 500],
  },
};

export const NOME_PRODUTO = { auto: "Auto", moto: "Moto", resid: "Residencial", empres: "Empresarial", vida: "Vida", saude: "Saúde", financ: "Financiamento" };
export const PRODUTOS_SIMULADOR = ["auto", "moto", "resid", "empres", "vida", "saude", "financ"];

const chave = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Produto da planilha (coluna PRODUTO da ALIMENTAÇÃO) → produto do manual, ou null se o manual não cobre. */
export function produtoDoManual(produto) {
  const p = chave(produto);
  if (p === "MOTO") return "moto";
  if (p === "AUTO" || p === "QUADRICICLO" || p === "FROTA") return "auto"; // Frota: tabela de Auto até a Supera definir
  if (p === "RESIDENCIAL" || p === "CONDOMINIO") return "resid";
  if (p === "EMPRESARIAL") return "empres";
  if (p === "VIDA" || p === "AP" || p === "APP" || p === "VIDAEMGRUPO" || p === "VIDAINDIVIDUAL") return "vida";
  if (p === "SAUDE" || p === "ODONTO") return "saude";
  if (p === "FINANCIAMENTO") return "financ";
  return null;
}

/** Índice da faixa da comissão da corretora (em %). */
export function faixa(regras, pctCorretora) {
  return regras.faixas.findIndex((lim) => pctCorretora <= lim + 1e-9);
}

/** Repasse ao consultor (% da comissão da corretora). tipo: "nova" ou "renov". */
export function repasse(regras, prod, tipo, pctCorretora) {
  if (regras.repasse.fixo[prod] != null) return regras.repasse.fixo[prod];
  const tab = regras.tabela[prod];
  if (!tab) return 0;
  return regras.repasse[tipo][tab][Math.max(0, faixa(regras, pctCorretora))];
}

/** Comissão do consultor de uma venda, antes do ajuste pela meta. */
export function comissaoVenda(regras, prod, tipo, premio, pctCorretora) {
  return premio * (pctCorretora / 100) * (repasse(regras, prod, tipo, pctCorretora) / 100);
}

/** Fração paga conforme o atingimento (em %): abaixo do piso, 50%; do piso em diante, o próprio atingimento. */
export function ajuste(regras, ating) {
  return ating < regras.piso ? regras.abaixoDoPiso : ating / 100;
}
export const rotuloAjuste = (regras, ating) => (ating < regras.piso ? `${Math.round(regras.abaixoDoPiso * 100)}%` : `${Math.round(ating)}%`);

function faixaExtra(n) {
  if (n < 3) return -1;
  if (n <= 5) return 0;
  if (n <= 8) return 1;
  if (n <= 14) return 2;
  if (n <= 20) return 3;
  return Math.min(19, 3 + Math.ceil((n - 20) / 5));
}

/** Valor-base da renda extra pelas vendas novas do produto no trimestre (antes do ajuste). */
export function valorBase(regras, prod, n) {
  const ini = regras.extraInicio[prod];
  if (!ini || n < (regras.minimo[prod] ?? 3)) return 0;
  const i = faixaExtra(n);
  if (i < 0) return 0;
  return i <= 3 ? ini[i] : ini[3] + regras.extraPasso[prod] * (i - 3);
}

/** Quantas vendas novas faltam para o próximo valor-base, ou null. */
export function proximaFaixa(regras, prod, n) {
  if (!regras.extraInicio[prod]) return null;
  const atual = valorBase(regras, prod, n);
  for (let k = n + 1; k <= 100; k++) {
    const v = valorBase(regras, prod, k);
    if (v > atual) return { faltam: k - n, valor: v };
  }
  return null;
}

/** Renda extra mensal da regra anterior (só para comparação). */
export function extraMensalAntiga(regras, prod, n) {
  const t = regras.extraMensalAntiga[prod];
  if (!t || n < 1) return 0;
  return t[regras.extraMensalAntiga.faixas.findIndex((l) => n <= l)];
}

/** Faixa de cor do atingimento de prêmio: abaixo do piso, do piso até 100%, 100% ou mais. */
export const faixaPremio = (regras, ating) => (ating < regras.piso ? "abaixo" : ating < 100 ? "atencao" : "ok");
/** Faixa de cor da taxa de renovação (em %). */
export const faixaRenovacao = (regras, taxa) => (taxa < regras.renovacao.amarelo ? "abaixo" : taxa < regras.renovacao.verde ? "atencao" : "ok");

/** Mescla regras salvas pelo gestor (configuração "regras_comissao") sobre as do manual. */
export function regrasComAjustes(salvas) {
  if (!salvas || typeof salvas !== "object") return REGRAS_PADRAO;
  const r = structuredClone(REGRAS_PADRAO);
  for (const k of ["piso", "abaixoDoPiso"]) if (typeof salvas[k] === "number") r[k] = salvas[k];
  if (salvas.renovacao) Object.assign(r.renovacao, salvas.renovacao);
  if (salvas.repasse) for (const t of ["nova", "renov", "fixo"]) if (salvas.repasse[t]) Object.assign(r.repasse[t], salvas.repasse[t]);
  if (salvas.extraInicio) Object.assign(r.extraInicio, salvas.extraInicio);
  if (salvas.extraPasso) Object.assign(r.extraPasso, salvas.extraPasso);
  if (salvas.minimo) Object.assign(r.minimo, salvas.minimo);
  return r;
}
