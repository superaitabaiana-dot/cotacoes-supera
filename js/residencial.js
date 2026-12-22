// Seguro Residencial (1.15): dados do imóvel, coberturas e assistências comparadas, e como reconhecer cada uma
// nos PDFs das seguradoras. Mesmo molde do Empresarial (empresarial.js); layout do documento aprovado pela Supera
// em 22/12/2026 (planejamento/prototipo-residencial.html). Coberturas levantadas nos exemplos de Allianz, Bradesco,
// HDI, Mapfre, Porto Seguro, Yelum e Zurich.
import { sem } from "./leitores/base.js?v=1.15.1";

/** Dados do segurado e do imóvel, comuns a todas as seguradoras. */
export const CAMPOS_RESIDENCIAL = [
  ["segurado", "Segurado(a)"], ["endereco", "Local segurado"], ["tipo_imovel", "Tipo de imóvel"], ["uso", "Uso do imóvel"],
  ["construcao", "Construção"], ["valor_risco", "Valor em risco (imóvel e conteúdo)"], ["vigencia_inicio", "Vigência de"], ["vigencia_fim", "Vigência até"],
  ["data_cotacao", "Data da cotação"], ["validade_cotacao", "Validade da cotação"],
];
/** Campos que precisam ser iguais em todos os PDFs: se diferirem, a comparação pode estar desigual. */
export const CONSISTENCIA_RESIDENCIAL = ["segurado", "tipo", "tipo_imovel", "uso", "vigencia_inicio", "vigencia_fim"];

/** Coberturas, na ordem do documento. ["grupo", "Nome"] abre uma faixa de grupo. Limite em <chave>, franquia em "f_<chave>". */
export const COBERTURAS_RESIDENCIAL = [
  ["premio_total", "Valor do seguro"],
  ["incendio", "Incêndio, raio e explosão"],
  ["grupo", "Danos ao imóvel"],
  ["danos_eletricos", "Danos elétricos"],
  ["vendaval", "Vendaval, granizo e furacão"],
  ["impacto_veiculos", "Impacto de veículos e queda de aeronave"],
  ["vidros", "Quebra de vidros, espelhos e mármores"],
  ["tubulacoes", "Danos por água e ruptura de tubulações"],
  ["desmoronamento", "Desmoronamento"],
  ["terremoto", "Tremor de terra"],
  ["grupo", "Bens e documentos"],
  ["roubo_bens", "Roubo e furto de bens"],
  ["eletronicos", "Eletrônicos e eletrodomésticos"],
  ["documentos", "Recomposição de documentos"],
  ["grupo", "Moradia e aluguel"],
  ["aluguel", "Perda ou pagamento de aluguel"],
  ["moradia_temporaria", "Moradia temporária"],
  ["salvamento", "Despesas de contenção e salvamento"],
  ["grupo", "Responsabilidade civil"],
  ["rc_familiar", "Responsabilidade civil familiar"],
  ["danos_morais", "Danos morais"],
  ["custo_defesa", "Custos de defesa"],
];
export const CHAVES_RESIDENCIAL = COBERTURAS_RESIDENCIAL.map(([k]) => k).filter((k) => k !== "grupo" && k !== "premio_total");

/** Assistências (serviços no local): o plano e os serviços, cada um incluso (true), não incluso (false) ou não mencionado (null). */
export const ASSISTENCIAS_RESIDENCIAL = [
  ["assistencia", "Plano de assistência"],
  ["s_chaveiro", "Chaveiro"],
  ["s_eletricista", "Eletricista"],
  ["s_encanador", "Encanador"],
  ["s_vidraceiro", "Vidraceiro"],
  ["s_desentupimento", "Desentupimento"],
  ["s_caca_vazamento", "Caça-vazamentos"],
  ["s_limpeza_caixa", "Limpeza de caixa d'água"],
  ["s_pequenos_reparos", "Pequenos reparos e fixações"],
  ["s_montagem", "Montagem e mudança de móveis"],
  ["s_linha_branca", "Conserto de eletrodomésticos"],
  ["s_ar_condicionado", "Ar-condicionado"],
  ["s_help_desk", "Suporte de informática"],
  ["s_checkup", "Check-up do lar"],
  ["s_dedetizacao", "Dedetização"],
  ["s_cobertura_provisoria", "Cobertura provisória de telhado"],
  ["s_vigilancia", "Vigilância após sinistro"],
  ["s_limpeza_sinistro", "Limpeza após sinistro"],
  ["s_hospedagem", "Hospedagem e mudança emergencial"],
  ["s_retorno", "Retorno antecipado"],
  ["s_cacamba", "Caçamba"],
  ["s_descarte", "Descarte de móveis e eletrônicos"],
  ["s_pet", "Assistência pet"],
  ["s_bike", "Assistência bike"],
];
export const SERVICOS_RESIDENCIAL = ASSISTENCIAS_RESIDENCIAL.filter(([k]) => k.startsWith("s_"));

/** Opção de uma seguradora no Residencial, com todos os campos vazios (serviços: null = não mencionado). */
export function opcaoResidencial(o = {}) {
  const base = { nome: "", premio_total: "", assistencia: "", outras_coberturas: "", pagamentos: [] };
  for (const k of CHAVES_RESIDENCIAL) { base[k] = ""; base["f_" + k] = ""; }
  for (const [k] of SERVICOS_RESIDENCIAL) base[k] = null;
  return { ...base, ...o };
}
/** Leitura de um PDF residencial, no mesmo formato das outras (seguradoras → opções). */
export function extracaoResidencial(o = {}) {
  const base = { produto: "residencial", tipo_documento: "SEGURADORA", tipo: "", validade_dias: null, seguradoras: [], alertas: [] };
  for (const [k] of CAMPOS_RESIDENCIAL) base[k] = "";
  return { ...base, ...o };
}

// ---------- Reconhecer coberturas pelo nome usado em cada seguradora (o primeiro padrão que casar decide) ----------
const PADROES = [
  ["assistencia", /ASSISTENCIA/],
  ["aluguel", /ALUGUE/],
  ["moradia_temporaria", /MORADIA|DESPESAS EXTRAORDINARIAS|HOSPEDAGEM/],
  ["documentos", /DOCUMENTOS|REGISTROS/],
  ["danos_morais", /DANOS MORAIS/],
  ["custo_defesa", /DEFESA/],
  ["rc_familiar", /FAMILIAR|RESPONSABILIDADE CIVIL|RESP\.? CIVIL|^RC\b/],
  ["salvamento", /SALVAMENTO|CONTENCAO/],
  ["terremoto", /TREMOR|TERREMOTO/],
  ["vendaval", /VENDAVAL|GRANIZO|FURACAO/],
  ["impacto_veiculos", /IMPACTO/],
  ["danos_eletricos", /DANOS ELETRIC/],
  ["eletronicos", /ELETRONICO|ELETRODOMESTICO/],
  ["desmoronamento", /DESMORONAMENTO/],
  ["tubulacoes", /TUBULA|DANOS POR AGUA|VAZAMENTO/],
  ["vidros", /VIDRO|ESPELHO|MARMORE/],
  ["roubo_bens", /ROUBO|FURTO|SUBTRACAO/],
  ["incendio", /INCEND|^BASICA\b|EXPLOSAO/],
];
/** Chave da cobertura (ou "assistencia") pelo nome usado no PDF; null quando não é nenhuma das comparadas. */
export function chaveResidencial(nome) {
  const t = sem(String(nome || "")).toUpperCase().replace(/[^A-Z0-9 .]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || /FORA (DO )?LOCAL/.test(t)) return null; // ex.: "Roubo de bens fora do local segurado" (fica em "outras")
  return PADROES.find(([, re]) => re.test(t))?.[0] || null;
}

// Serviços citados numa lista do PDF: só marca "incluso" o que aparece (o resto fica "não mencionado").
const SERV = [
  ["s_chaveiro", /CHAVEIRO/], ["s_eletricista", /ELETRICISTA|REPARO ELETRICO/], ["s_encanador", /ENCANADOR|HIDRAULIC/], ["s_vidraceiro", /VIDRACEIRO/],
  ["s_desentupimento", /DESENTUPIMENTO/], ["s_limpeza_caixa", /CAIXAS? D.{0,3}AGUA/],
  ["s_pequenos_reparos", /PEQUENOS REPAROS|FIXACA?O|FIXACOES|MARIDO DE ALUGUEL|VENTILADOR|INSTALACAO DE (CHUVEIRO|LUMINARIA)/],
  ["s_linha_branca", /LINHA BRANCA|ELETRODOMESTICO|GELADEIRA|LAVADORA|MAQUINA DE LAVAR|MICRO ?ONDAS/], ["s_ar_condicionado", /AR.?CONDICIONADO/],
  ["s_help_desk", /HELP ?DESK|INFORMATICA|SUPORTE TECNOLOGICO/], ["s_cobertura_provisoria", /COBERTURA PROVISORIA/],
  ["s_hospedagem", /HOSPEDAGEM|GUARDA.?MOVEIS|MUDANCA E GUARDA/], ["s_pet", /\bPETS?\b|VETERINAR/], ["s_bike", /\bBIKE\b|BICICLETA/],
  // 1.15: serviços que diferenciam os planos (pedido do sócio: mostrar os bons serviços, como os da Allianz)
  ["s_caca_vazamento", /CACA.?VAZAMENTO|VERIFICACAO DE POSSIVE(L|IS) VAZAMENTO|REVISAO HIDRAULICA PARA VAZAMENTO/],
  ["s_montagem", /MONTAGE(M|NS) DE MOVEIS|MUDANCA DE (MOVEIS|MOBILIARIO)|REMANEJAMENTO DE MOVEIS/],
  ["s_checkup", /CHECK.?UP|INSPECAO DOMICILIAR/], ["s_dedetizacao", /DEDETIZA|DESINSETIZA/],
  ["s_vigilancia", /VIGIA|VIGILAN/], ["s_limpeza_sinistro", /LIMPEZA DA RESIDENCIA|(?:^|\s{2,})-?\s*LIMPEZA(?:\s{2,}|\s*$)/m],
  ["s_retorno", /RETORNO ANTECIPADO|REGRESSO ANTECIPADO/], ["s_cacamba", /CACAMBA/], ["s_descarte", /DESCARTE/],
];
export function servicosResidencial(texto) {
  const t = sem(String(texto || "")).toUpperCase(), out = {};
  for (const [k, re] of SERV) if (re.test(t)) out[k] = true;
  return out;
}
