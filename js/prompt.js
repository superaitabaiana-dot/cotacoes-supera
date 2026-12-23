// Pedido de leitura para colar no claude.ai (reserva para seguradoras sem leitor automático).
// Mesmas regras de supabase/functions/extrair/contrato.ts; ao mudar uma, mude a outra.
import { extracao, opcao } from "./leitores/base.js?v=1.15.2";
import { ASSISTENCIAS_RESIDENCIAL, CHAVES_RESIDENCIAL, COBERTURAS_RESIDENCIAL, extracaoResidencial, opcaoResidencial } from "./residencial.js?v=1.15.2";
import { ASSISTENCIAS_EMPRESARIAL, CHAVES_COBERTURA, COBERTURAS_EMPRESARIAL, extracaoEmpresarial, opcaoEmpresarial } from "./empresarial.js?v=1.15.2";
import { fmtDate } from "./util.js?v=1.15.2";

const MODELO = JSON.stringify({
  ...extracao(), tipo_documento: "SEGURADORA|MULTICALCULO|OUTRO", tipo: "NOVO|RENOVACAO|", cobertura_menor_25: "SIM|NÃO|",
  seguradoras: [{ seguradora: "", numero_cotacao: "", opcoes: [{ ...opcao(), pagamentos: [{ forma: "", parcelas: 1, valor_parcela: "", valor_entrada: "", total: "", juros: false }] }] }],
});

const REGRAS = `Você é o assistente de backoffice da Supera Seguros, uma corretora brasileira. Abaixo está o TEXTO extraído de um PDF de cotação de seguro auto (ou moto). Pode ser de uma única seguradora ou um comparativo de multicálculo (Segfy, Agger) com várias. Dados pessoais foram trocados por marcadores como [CPF]; não tente reconstruí-los.

Extraia os campos com FIDELIDADE ABSOLUTA ao documento. É melhor deixar um campo vazio do que adivinhar.
- Nunca invente, estime ou calcule valores. Todo valor em R$ precisa aparecer no texto. Campo ausente: "" (ou null nos serviços).
- Valores no formato "R$ 1.234,56", com os dígitos exatamente como no documento. Datas em dd/mm/aaaa (transcreva datas por extenso).
- "seguradoras": uma entrada por seguradora do documento. "opcoes": um item para cada opção apresentada (franquia normal x reduzida, valor de mercado x determinado, pacotes).
- "fipe": percentual (ex.: "100%"); valor determinado: "VALOR DETERMINADO R$ x"; sem casco: descreva (ex.: "100% (SÓ ROUBO/FURTO)").
- "franquia": até 32 caracteres, valor e tipo (ex.: "R$ 2.874,00 (REDUZIDA)"); sem casco: "NÃO SE APLICA".
- Danos materiais, corporais e morais, APP ("R$ x POR PASSAGEIRO"), guincho ("300 KM", "SEM LIMITE DE KM"), carro reserva ("7 DIAS BÁSICO"): se não contratado, "NÃO CONTRATADO" (carro reserva: "NÃO").
- "vidros": rótulo de até 25 caracteres ("COMPLETA", "SÓ VIDROS", "VIDROS + RETROVISORES", "NÃO CONTRATADO").
- "logo_marca" (vidros com logomarca), "pequenos_reparos" (martelinho, arranhões, reparo rápido), "para_choque" (reparo ou troca de para-choque), "roda_pneu": true se contratado, false se não contratado, null se não mencionado. Se o PDF junta "martelinho e para-choque" num serviço só, use o mesmo valor nos dois.
- "outras_coberturas": só o que não cabe em outro campo, por extenso, sem siglas, até 80 caracteres.
- "premio_total": prêmio total com IOF, à vista.
- "pagamentos": para cada forma de pagamento, até 3 linhas: à vista, maior parcelamento sem juros e maior parcelamento com juros. "parcelas" inteiro; primeira parcela diferente vai em "valor_entrada".
- "estado_civil": do principal condutor. "tipo": "NOVO" ou "RENOVACAO". "validade_cotacao": data; se só houver prazo em dias, deixe "" e preencha "validade_dias".
- "alertas": até 5 pontos que o consultor deve conferir.

Responda SOMENTE com um JSON neste formato, sem texto antes ou depois:`;

// Seguro Empresarial (1.14): mesmas regras de fidelidade, com as coberturas e assistências comparadas.
const MODELO_EMP = JSON.stringify({ ...extracaoEmpresarial(), tipo: "NOVO|RENOVACAO|", produto: undefined,
  seguradoras: [{ seguradora: "", numero_cotacao: "", opcoes: [{ ...opcaoEmpresarial(), pagamentos: [{ forma: "", parcelas: 1, valor_parcela: "", valor_entrada: "", total: "", juros: false }] }] }] });
const REGRAS_EMP = `Você é o assistente de backoffice da Supera Seguros, uma corretora brasileira. Abaixo está o TEXTO extraído de um PDF de cotação de SEGURO EMPRESARIAL de uma seguradora.

Extraia os campos com FIDELIDADE ABSOLUTA ao documento. É melhor deixar um campo vazio do que adivinhar.
- Nunca invente, estime ou calcule valores. Todo valor em R$ precisa aparecer no texto. Campo ausente: "" (ou null nos serviços).
- Valores no formato "R$ 1.234,56". Datas em dd/mm/aaaa.
- Empresa: "segurado" (razão social), "cnpj", "atividade", "endereco" (rua, número - bairro - cidade/UF), "construcao", "valor_risco" (valor em risco de danos materiais), "lucros_cessantes" (valor em risco de lucros cessantes, com o período indenitário entre parênteses, se houver).
- Coberturas: para cada uma, o limite máximo de indenização em "<chave>" e a franquia em "f_<chave>", em poucas palavras ("10%, mín. R$ 1.000,00", "Sem franquia", "5 dias"). Cobertura não contratada: "NÃO CONTRATADO". Chaves: ${COBERTURAS_EMPRESARIAL.filter(([k]) => CHAVES_COBERTURA.includes(k)).map(([k, r]) => `${k} (${r})`).join("; ")}.
- "outras_coberturas": coberturas do PDF que não cabem nas chaves acima, separadas por "; ".
- "assistencia": nome do plano de assistência 24 horas. Serviços: ${ASSISTENCIAS_EMPRESARIAL.filter(([k]) => k.startsWith("s_")).map(([k, r]) => `${k} (${r})`).join("; ")}: true se o PDF lista o serviço, null se não menciona.
- "premio_total": prêmio total com IOF. "pagamentos": para cada forma de pagamento, até 3 linhas: à vista, maior parcelamento sem juros e maior parcelamento com juros.
- "tipo": "NOVO" ou "RENOVACAO". "validade_cotacao": data; se só houver prazo em dias, deixe "" e preencha "validade_dias".
- "alertas": até 5 pontos que o consultor deve conferir.

Responda SOMENTE com um JSON neste formato, sem texto antes ou depois:`;

// Seguro Residencial (1.15): mesmo formato do Empresarial, com os dados do imóvel e várias opções por seguradora.
const MODELO_RES = JSON.stringify({ ...extracaoResidencial(), tipo: "NOVO|RENOVACAO|", produto: undefined,
  seguradoras: [{ seguradora: "", numero_cotacao: "", opcoes: [{ ...opcaoResidencial(), pagamentos: [{ forma: "", parcelas: 1, valor_parcela: "", valor_entrada: "", total: "", juros: false }] }] }] });
const REGRAS_RES = `Você é o assistente de backoffice da Supera Seguros, uma corretora brasileira. Abaixo está o TEXTO extraído de um PDF de cotação de SEGURO RESIDENCIAL de uma seguradora.

Extraia os campos com FIDELIDADE ABSOLUTA ao documento. É melhor deixar um campo vazio do que adivinhar.
- Nunca invente, estime ou calcule valores. Todo valor em R$ precisa aparecer no texto. Campo ausente: "" (ou null nos serviços).
- Valores no formato "R$ 1.234,56". Datas em dd/mm/aaaa.
- Imóvel: "segurado" (nome), "endereco" (rua, número - bairro - cidade/UF), "tipo_imovel" (Casa, Apartamento...), "uso" (Habitual ou Veraneio), "construcao", "valor_risco" (valor em risco declarado, se houver).
- Coberturas: para cada uma, o limite máximo de indenização em "<chave>" e a franquia em "f_<chave>", em poucas palavras ("10%, mín. R$ 500,00", "Sem franquia"). Cobertura não contratada: "NÃO CONTRATADO". Chaves: ${COBERTURAS_RESIDENCIAL.filter(([k]) => CHAVES_RESIDENCIAL.includes(k)).map(([k, r]) => `${k} (${r})`).join("; ")}.
- Se o PDF traz mais de um pacote/plano com valores diferentes, crie uma opção para cada um, com o nome do pacote em "nome".
- "outras_coberturas": coberturas do PDF que não cabem nas chaves acima, separadas por "; ".
- "assistencia": nome do plano de assistência. Serviços: ${ASSISTENCIAS_RESIDENCIAL.filter(([k]) => k.startsWith("s_")).map(([k, r]) => `${k} (${r})`).join("; ")}: true se o PDF lista o serviço para o plano contratado, null se não menciona.
- "premio_total": prêmio total com IOF. "pagamentos": para cada forma de pagamento, até 3 linhas: à vista, maior parcelamento sem juros e maior parcelamento com juros.
- "tipo": "NOVO" ou "RENOVACAO". "validade_cotacao": data; se só houver prazo em dias, deixe "" e preencha "validade_dias".
- "alertas": até 5 pontos que o consultor deve conferir.

Responda SOMENTE com um JSON neste formato, sem texto antes ou depois:`;

export function montarPrompt(textoMascarado, produto = "auto") {
  if (produto === "residencial") return `${REGRAS_RES}\n${MODELO_RES}\n\nData de hoje: ${fmtDate(new Date())}.\n\nTEXTO DA COTAÇÃO:\n"""\n${textoMascarado}\n"""`;
  if (produto === "empresarial") return `${REGRAS_EMP}\n${MODELO_EMP}\n\nData de hoje: ${fmtDate(new Date())}.\n\nTEXTO DA COTAÇÃO:\n"""\n${textoMascarado}\n"""`;
  return `${REGRAS}\n${MODELO}\n\nData de hoje: ${fmtDate(new Date())}.\n\nTEXTO DA COTAÇÃO:\n"""\n${textoMascarado}\n"""`;
}

/** Lê a resposta colada do Claude e completa os campos que faltarem com vazio. */
export function lerResposta(texto, produto = "auto") {
  const t = String(texto || "");
  const ini = t.indexOf("{"), fim = t.lastIndexOf("}");
  if (ini < 0 || fim <= ini) throw new Error("Não encontrei o JSON na resposta. Copie a resposta inteira do Claude.");
  let d;
  try { d = JSON.parse(t.slice(ini, fim + 1)); } catch { throw new Error("A resposta veio incompleta ou com texto misturado. Peça ao Claude para responder só com o JSON e cole de novo."); }
  if (!Array.isArray(d.seguradoras) || !d.seguradoras.length) throw new Error("A resposta não trouxe nenhuma seguradora.");
  const emp = produto === "empresarial", res = produto === "residencial";
  const out = res ? extracaoResidencial(d) : emp ? extracaoEmpresarial(d) : extracao(d), op = res ? opcaoResidencial : emp ? opcaoEmpresarial : opcao;
  out.seguradoras = d.seguradoras.map((s) => ({ seguradora: s.seguradora || "Seguradora", numero_cotacao: s.numero_cotacao || "",
    opcoes: (s.opcoes?.length ? s.opcoes : [{}]).map((o) => op({ ...o, pagamentos: Array.isArray(o.pagamentos) ? o.pagamentos : [] })) }));
  out.alertas = ["Lido pelo Claude a partir do texto colado.", ...(Array.isArray(d.alertas) ? d.alertas : [])];
  return out;
}
