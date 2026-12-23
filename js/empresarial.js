// Seguro Empresarial (1.14): campos da empresa, coberturas e assistências comparadas, e como reconhecer cada uma
// nos PDFs das seguradoras. Usado na leitura (leitores/empresarial.js), na conferência (app.js), nas regras
// (validacao.js) e no documento (documento.js, que segue o layout do Auto aprovado pela Supera em 22/12/2026).
import { sem } from "./leitores/base.js?v=1.15.2";

/** Dados da empresa e do local, comuns a todas as seguradoras. */
export const CAMPOS_EMPRESARIAL = [
  ["segurado", "Empresa (segurado)"], ["cnpj", "CNPJ"], ["atividade", "Atividade"], ["endereco", "Local segurado"],
  ["construcao", "Construção"], ["valor_risco", "Valor em risco (prédio e conteúdo)"], ["lucros_cessantes", "Lucros cessantes (valor em risco)"],
  ["vigencia_inicio", "Vigência de"], ["vigencia_fim", "Vigência até"], ["data_cotacao", "Data da cotação"], ["validade_cotacao", "Validade da cotação"],
];
/** Campos que precisam ser iguais em todos os PDFs: se diferirem, a comparação pode estar desigual. */
export const CONSISTENCIA_EMPRESARIAL = ["segurado", "cnpj", "tipo", "valor_risco", "vigencia_inicio", "vigencia_fim"];

/**
 * Coberturas (o que a seguradora indeniza), na ordem do documento. ["grupo", "Nome"] abre uma faixa de grupo.
 * Cada cobertura tem o limite em <chave> e a franquia em "f_<chave>".
 */
export const COBERTURAS_EMPRESARIAL = [
  ["premio_total", "Valor do seguro"],
  ["incendio", "Incêndio, raio e explosão"],
  ["grupo", "Danos ao imóvel e aos bens"],
  ["vendaval", "Vendaval, granizo e fumaça"],
  ["impacto_veiculos", "Impacto de veículos e queda de aeronave"],
  ["danos_eletricos", "Danos elétricos"],
  ["tumultos", "Tumultos, greves e lock-out"],
  ["desmoronamento", "Desmoronamento"],
  ["vazamento", "Vazamento de tanques e tubulações"],
  ["vidros", "Vidros, espelhos e mármores"],
  ["anuncios", "Anúncios e letreiros luminosos"],
  ["equipamentos", "Equipamentos eletrônicos"],
  ["equip_portateis", "Equipamentos portáteis"],
  ["grupo", "Roubo"],
  ["roubo_bens", "Roubo e furto de bens"],
  ["roubo_valores", "Roubo de valores no local"],
  ["roubo_transito", "Roubo de valores em trânsito"],
  ["grupo", "Lucros e despesas"],
  ["lucros_cessantes", "Lucros cessantes"],
  ["despesas_fixas", "Despesas fixas"],
  ["aluguel", "Perda ou pagamento de aluguel"],
  ["documentos", "Recomposição de documentos"],
  ["salvamento", "Despesas de contenção e salvamento"],
  ["demolicao", "Demolição e desentulho"],
  ["grupo", "Responsabilidade civil"],
  ["rc_operacoes", "Responsabilidade civil operações"],
  ["rc_empregador", "Responsabilidade civil empregador"],
  ["danos_morais", "Danos morais"],
  ["custo_defesa", "Custos de defesa"],
];
/** Só as chaves das coberturas (sem o preço e sem as faixas de grupo). */
export const CHAVES_COBERTURA = COBERTURAS_EMPRESARIAL.map(([k]) => k).filter((k) => k !== "grupo" && k !== "premio_total");

/** Assistências: serviços de atendimento no local (não são indenização). Tabela própria no documento. */
export const ASSISTENCIAS_EMPRESARIAL = [
  ["assistencia", "Plano de assistência"],
  ["s_chaveiro", "Chaveiro"],
  ["s_eletricista", "Eletricista"],
  ["s_encanador", "Encanador"],
  ["s_vidraceiro", "Vidraceiro"],
  ["s_desentupimento", "Desentupimento"],
  ["s_eletrodomesticos", "Reparo de eletrodomésticos e ar-condicionado"],
  ["s_vigilancia", "Vigilância após sinistro"],
  ["s_limpeza", "Limpeza após sinistro"],
  ["s_cobertura_provisoria", "Cobertura provisória de telhado"],
];
export const SERVICOS_EMPRESARIAL = ASSISTENCIAS_EMPRESARIAL.filter(([k]) => k.startsWith("s_"));

/** Opção de uma seguradora no Empresarial, com todos os campos vazios (serviços: null = não mencionado). */
export function opcaoEmpresarial(o = {}) {
  const base = { nome: "", premio_total: "", assistencia: "", outras_coberturas: "", pagamentos: [] };
  for (const k of CHAVES_COBERTURA) { base[k] = ""; base["f_" + k] = ""; }
  for (const [k] of SERVICOS_EMPRESARIAL) base[k] = null;
  return { ...base, ...o };
}
/** Leitura de um PDF empresarial, no mesmo formato da leitura do Auto (seguradoras → opções). */
export function extracaoEmpresarial(o = {}) {
  const base = { produto: "empresarial", tipo_documento: "SEGURADORA", tipo: "", validade_dias: null, seguradoras: [], alertas: [] };
  for (const [k] of CAMPOS_EMPRESARIAL) base[k] = "";
  return { ...base, ...o };
}

// ---------- Reconhecer coberturas e assistências pelo nome usado em cada seguradora ----------
// A ordem importa: o primeiro padrão que casar decide (ex.: "Perda de Lucro Bruto - Incêndio" é lucro, não incêndio).
const PADROES = [
  ["assistencia", /ASSISTENCIA/],
  ["lucros_cessantes", /LUCRO|DIAS DE PARALISA/],
  ["despesas_fixas", /DESPESAS FIXAS/],
  ["aluguel", /ALUGUEL/],
  ["documentos", /DOCUMENTOS|REGISTROS/],
  ["danos_morais", /DANOS MORAIS/],
  ["rc_empregador", /EMPREGADOR/],
  ["custo_defesa", /DEFESA/],
  ["salvamento", /SALVAMENTO|CONTENCAO/],
  ["demolicao", /DEMOLICAO|DESENTULHO/],
  ["vendaval", /VENDAVAL|GRANIZO|FURACAO/],
  ["impacto_veiculos", /IMPACTO DE VEICULO/],
  ["danos_eletricos", /DANOS ELETRIC/],
  ["tumultos", /TUMULTO/],
  ["desmoronamento", /DESMORONAMENTO/],
  ["vazamento", /VAZAMENTO|RUPTURA DE TUBULA|RUPT\.? TUBULA/],
  ["equip_portateis", /PORTATE/],
  ["equipamentos", /EQUIPAMENTOS? ELETRONIC|^EQUIPAMENTOS$/],
  ["vidros", /VIDRO|VITRINE/],
  ["anuncios", /ANUNCIO|LETREIRO|PAINE/],
  ["roubo_transito", /TRANSITO/],
  ["roubo_valores", /VALORES/],
  ["roubo_bens", /ROUBO|FURTO|SUBTRACAO DE BENS/],
  ["rc_operacoes", /OPERACO|ESTABELECIMENTO|^RESPONSABILIDADE CIVIL$|^RC$/],
  ["incendio", /INCEND|^BASICA$/],
];
/** Chave da cobertura (ou "assistencia") pelo nome usado no PDF; null quando não é nenhuma das comparadas. */
export function chaveCobertura(nome) {
  const t = sem(String(nome || "")).toUpperCase().replace(/[^A-Z0-9 .]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  return PADROES.find(([, re]) => re.test(t))?.[0] || null;
}

/**
 * Franquia em poucas palavras, copiando os números do PDF:
 * "10.00% sobre os prejuízos indenizáveis com mínimo de R$ 1.000,00" → "10%, mín. R$ 1.000,00";
 * "Não há." / "Sem Franquia" → "Sem franquia"; "120 Hrs" → "120 horas"; "5 dias de paralisação" → "5 dias".
 */
export function franquiaTexto(s) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  if (!t || t === "-") return "";
  if (/^(sem franquia|n[aã]o h[aá]|isento)\.?$/i.test(t)) return "Sem franquia";
  // HDI, lucro bruto: uma franquia por faixa de período indenitário
  const faixas = [...t.matchAll(/Per[ií]odo Indenit[aá]rio (\d+ a \d+ meses),? Franquia (\d+) dias?/gi)];
  if (faixas.length) return faixas.map((m) => `${m[2]} dias (${m[1]})`).join(" / ");
  const mins = [...t.matchAll(/m[ií]n(?:imo|\.)?\s*(?:de\s*)?R\$\s*([\d.]+,\d{2})/gi)].map((m) => m[1]);
  const pcts = [...t.matchAll(/(\d{1,3}(?:[.,]\d+)?)\s*%/g)].map((m) => String(parseFloat(m[1].replace(",", "."))));
  const raio = /^queda de raio/i.test(t) ? "Queda de raio: " : "";
  if (pcts.length && mins.length) return raio + mins.map((m, i) => `${pcts[i] ?? pcts[pcts.length - 1]}%, mín. R$ ${m}`).join(" / ");
  if (pcts.length) return raio + `${pcts[0]}% ${/indeniza/i.test(t) && !/preju/i.test(t) ? "das indenizações" : "dos prejuízos"}`;
  const tempo = t.match(/(\d+)\s*(dias?|hrs?\b|horas?)/i);
  if (tempo) return `${tempo[1]} ${/^h/i.test(tempo[2]) ? "horas" : "dias"}`;
  const v = t.match(/R\$\s*([\d.]+,\d{2})/) || t.match(/^([\d.]+,\d{2})$/);
  if (v) return `R$ ${v[1]}`;
  return t.slice(0, 60);
}

// Serviços de assistência citados numa lista do PDF. Só marca "incluso" o que aparece; o que não aparece fica
// "não mencionado" (a lista não diz o que ficou de fora).
const SERV = [
  ["s_chaveiro", /CHAVEIRO/], ["s_eletricista", /ELETRICISTA/], ["s_encanador", /ENCANADOR/], ["s_vidraceiro", /VIDRACEIRO/],
  ["s_desentupimento", /DESENTUPIMENTO/], ["s_eletrodomesticos", /AR CONDICIONADO|GELADEIRA|MICRO ?ONDAS|ELETRONICOS DIVERSOS|ELETRODOMESTICO|FOGAO/],
];
const SERV_SINISTRO = [["s_vigilancia", /VIGIA|VIGILANCIA/], ["s_limpeza", /LIMPEZA/], ["s_cobertura_provisoria", /COBERTURA PROVISORIA/]];
/** @param texto lista de serviços; @param sinistro trecho dos "serviços de sinistro" (vigia, limpeza, cobertura provisória) */
export function servicosDaLista(texto, sinistro = "") {
  const t = sem(String(texto || "")).toUpperCase(), s = sem(String(sinistro || "")).toUpperCase(), out = {};
  for (const [k, re] of SERV) if (re.test(t)) out[k] = true;
  for (const [k, re] of SERV_SINISTRO) if (re.test(s)) out[k] = true;
  return out;
}
