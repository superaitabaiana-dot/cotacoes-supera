// Junta as leituras de vários PDFs (uma por seguradora, ou um multicálculo) numa única cotação para conferência.
import { addDays, brl, fmtDate, norm, parseBRL, parseDate, uid } from "./util.js?v=1.15.2";
import { CAMPOS_RESIDENCIAL, CHAVES_RESIDENCIAL, COBERTURAS_RESIDENCIAL, CONSISTENCIA_RESIDENCIAL, SERVICOS_RESIDENCIAL } from "./residencial.js?v=1.15.2";
import { CAMPOS_EMPRESARIAL, CHAVES_COBERTURA, COBERTURAS_EMPRESARIAL, CONSISTENCIA_EMPRESARIAL, SERVICOS_EMPRESARIAL } from "./empresarial.js?v=1.15.2";

/** Campos do cliente, veículo e vigência, comuns a todas as seguradoras. */
export const CAMPOS_COMUNS = [
  ["segurado", "Segurado"], ["condutor", "Condutor principal"], ["estado_civil", "Estado civil do condutor"],
  ["cep", "CEP de pernoite"], ["uso", "Uso"], ["veiculo", "Veículo"], ["placa", "Placa"], ["ano_modelo", "Ano/modelo"],
  ["valor_referencia", "Valor de referência (FIPE)"], ["seguradora_anterior", "Seguradora anterior"], ["bonus", "Classe de bônus"],
  ["vigencia_inicio", "Vigência de"], ["vigencia_fim", "Vigência até"], ["vencimento_anterior", "Vencimento da apólice atual"],
  ["data_cotacao", "Data da cotação"], ["validade_cotacao", "Validade da cotação"], ["cobertura_menor_25", "Condutor menor de 25 anos"],
];

/** Campos que precisam ser iguais em todos os PDFs: se diferirem, a comparação pode estar desigual. */
export const CAMPOS_CONSISTENCIA = ["tipo_veiculo", "segurado", "condutor", "cep", "placa", "uso", "tipo", "bonus", "valor_referencia", "vigencia_inicio", "vigencia_fim"];

/** Coberturas comparadas entre seguradoras, na ordem do documento. */
export const COBERTURAS = [
  ["franquia", "Franquia"], ["fipe", "FIPE"], ["danos_materiais", "Danos materiais a terceiros"], ["danos_corporais", "Danos corporais a terceiros"],
  ["danos_morais", "Danos morais a terceiros"], ["app", "Acidentes pessoais (APP)"], ["vidros", "Vidros"], ["carro_reserva", "Carro reserva"],
  ["guincho", "Assistência e guincho"], ["outras_coberturas", "Outras coberturas"],
];
export const SERVICOS = [["logo_marca", "Logomarca"], ["pequenos_reparos", "Pequenos reparos"], ["para_choque", "Reparo em para-choque"], ["roda_pneu", "Roda e pneu"]];

/** Campos, coberturas e serviços de cada produto (1.14: Auto e Empresarial). */
export function perfilProduto(dados) {
  if (dados?.produto === "residencial") return {
    campos: CAMPOS_RESIDENCIAL, consistencia: CONSISTENCIA_RESIDENCIAL, servicos: SERVICOS_RESIDENCIAL,
    coberturas: COBERTURAS_RESIDENCIAL.filter(([k]) => k !== "grupo" && k !== "premio_total"), chaves: CHAVES_RESIDENCIAL };
  if (dados?.produto === "empresarial") return {
    campos: CAMPOS_EMPRESARIAL, consistencia: CONSISTENCIA_EMPRESARIAL, servicos: SERVICOS_EMPRESARIAL,
    coberturas: COBERTURAS_EMPRESARIAL.filter(([k]) => k !== "grupo" && k !== "premio_total"), chaves: CHAVES_COBERTURA };
  return { campos: CAMPOS_COMUNS, consistencia: CAMPOS_CONSISTENCIA, servicos: SERVICOS, coberturas: COBERTURAS, chaves: COBERTURAS.map(([k]) => k) };
}

export function novaCotacao(produto = "auto") {
  return { produto, fonte: "seguradoras", comum: { tipo: "" }, seguradoras: [], fontes: [], recomendada: null, nota: "", validade_calculada: false };
}

/**
 * Opção que abre selecionada: a primeira completa (casco com franquia em R$, sem restrição a roubo/furto ou perda total),
 * para o comparativo ficar equivalente entre as seguradoras. Sem nenhuma completa, a primeira. O consultor pode trocar.
 */
export function opcaoCompleta(opcoes = []) {
  const i = opcoes.findIndex((o) => o.fipe && /R\$/.test(o.franquia || "") && !/SÓ ROUBO|SÓ INCÊNDIO|PERDA TOTAL|NÃO SE APLICA/i.test(o.fipe));
  return i < 0 ? 0 : i;
}

/** Acrescenta a leitura de um PDF à cotação. `fonte` = { id, arquivo_nome, extracao, ocr? } (ocr: lido pela imagem). */
export function incorporar(dados, fonte) {
  const x = fonte.extracao || {};
  const valores = {};
  for (const [k] of perfilProduto(dados).campos) valores[k] = x[k] ?? "";
  valores.tipo = x.tipo ?? "";
  valores.tipo_veiculo = x.tipo_veiculo ?? ""; // AUTO ou MOTO (leitura automática); vazio quando não informado
  if (!valores.validade_cotacao && x.validade_dias && parseDate(x.data_cotacao)) {
    valores.validade_cotacao = fmtDate(addDays(parseDate(x.data_cotacao), Number(x.validade_dias)));
    valores._validade_calculada = true;
  }
  const nomes = (x.seguradoras || []).map((s) => s.seguradora).filter(Boolean);
  dados.fontes.push({ id: fonte.id, arquivo_nome: fonte.arquivo_nome, tipo_documento: x.tipo_documento || "SEGURADORA", alertas: x.alertas || [], valores, nomes, ...(fonte.ocr ? { ocr: true } : {}) });
  if (x.tipo_documento === "MULTICALCULO") dados.fonte = "segfy";

  for (const s of x.seguradoras || []) {
    dados.seguradoras.push({
      id: uid(), nome: s.seguradora || "Seguradora", numero: s.numero_cotacao || "", fonte_id: fonte.id,
      incluir: true, opcao: opcaoCompleta(s.opcoes),
      opcoes: (s.opcoes?.length ? s.opcoes : [{}]).map((o) => ({ ...o, pagamentos: (o.pagamentos || []).map((p) => ({ ...p, sel: true })) })),
    });
  }
  recalcularComum(dados);
  return dados;
}

export function removerFonte(dados, fonteId) {
  dados.fontes = dados.fontes.filter((f) => f.id !== fonteId);
  dados.seguradoras = dados.seguradoras.filter((s) => s.fonte_id !== fonteId);
  if (dados.recomendada && !dados.seguradoras.some((s) => s.id === dados.recomendada)) dados.recomendada = null;
  dados.fonte = dados.fontes.some((f) => f.tipo_documento === "MULTICALCULO") ? "segfy" : "seguradoras";
  recalcularComum(dados, true);
}

/** Preenche os campos comuns com o primeiro valor encontrado; a validade é a mais curta entre os PDFs. */
export function recalcularComum(dados, refazer = false) {
  const c = dados.comum;
  for (const k of [...perfilProduto(dados).campos.map(([k]) => k), "tipo", "tipo_veiculo"]) {
    if (!refazer && c[k]) continue;
    if (k === "validade_cotacao") continue;
    c[k] = dados.fontes.map((f) => f.valores[k]).find((v) => v) || (refazer ? "" : c[k] || "");
  }
  // CEP: Yelum e Aliro trazem só os 5 primeiros dígitos; se outro PDF traz o CEP completo que começa igual, usa o completo.
  const digCep = soDigitos(c.cep);
  if (digCep.length < 8) {
    const completo = dados.fontes.map((f) => f.valores.cep).find((v) => soDigitos(v).length === 8 && (!digCep || soDigitos(v).startsWith(digCep)));
    if (completo) c.cep = completo;
  }
  if (refazer || !c.validade_cotacao) {
    const validas = dados.fontes.map((f) => ({ d: parseDate(f.valores.validade_cotacao), calc: f.valores._validade_calculada })).filter((v) => v.d);
    validas.sort((a, b) => a.d - b.d);
    c.validade_cotacao = validas[0] ? fmtDate(validas[0].d) : "";
    dados.validade_calculada = !!validas[0]?.calc;
  }
}

const soDigitos = (v) => String(v || "").replace(/\D/g, "");

/** Chave de comparação: ignora acento, caixa, espaços e pontuação; CEP só pelos dígitos; bônus pelo número ("03" = "3"). */
function chaveComparacao(k, v) {
  if (k === "valor_referencia") return String(parseBRL(v));
  if (k === "cep") return soDigitos(v);
  if (k === "bonus" && /^\s*\d+\s*$/.test(v)) return String(parseInt(v, 10));
  return norm(v);
}

/** Para cada campo de consistência, os valores diferentes encontrados e de qual PDF vieram. */
export function divergencias(dados) {
  const out = {};
  if (dados.fontes.length < 2) return out;
  for (const k of perfilProduto(dados).consistencia) {
    const vistos = new Map();
    for (const f of dados.fontes) {
      const v = f.valores[k]; if (!v) continue;
      const chave = chaveComparacao(k, v);
      if (!vistos.has(chave)) vistos.set(chave, { valor: v, origens: [] });
      vistos.get(chave).origens.push(f.nomes.join(", ") || f.arquivo_nome);
    }
    // CEP incompleto (5 dígitos, Yelum/Aliro) não é divergência se houver um único CEP completo que começa com ele.
    if (k === "cep") for (const [ch, g] of [...vistos]) {
      if (ch.length >= 8) continue;
      const alvos = [...vistos.keys()].filter((o) => o.length === 8 && o.startsWith(ch));
      if (alvos.length === 1) { vistos.get(alvos[0]).origens.push(...g.origens); vistos.delete(ch); }
    }
    if (vistos.size > 1) out[k] = [...vistos.values()];
  }
  return out;
}

export const opcaoAtual = (s) => s.opcoes[s.opcao] || s.opcoes[0] || {};
export const incluidas = (dados) => dados.seguradoras.filter((s) => s.incluir);
export const preco = (s) => parseBRL(opcaoAtual(s).premio_total);

/** Seguradoras incluídas, da mais barata à mais cara (sem preço vão para o fim). */
export function ordenadas(dados) {
  return incluidas(dados).slice().sort((a, b) => (isNaN(preco(a)) ? Infinity : preco(a)) - (isNaN(preco(b)) ? Infinity : preco(b)));
}

export function tipoFranquia(f) {
  const t = norm(f);
  if (t.includes("reduzida")) return "reduzida";
  if (t.includes("majorada") || t.includes("ampliada")) return "majorada";
  if (t.includes("facultativa")) return "facultativa";
  if (t.includes("obrigatoria") || t.includes("normal") || t.includes("basica")) return "normal";
  return "";
}

/** Maior parcelamento sem juros entre os planos marcados, para a linha de destaque do preço. */
export function melhorParcelamento(op) {
  const sem = (op.pagamentos || []).filter((p) => p.sel && !p.juros && (+p.parcelas || 1) > 1)
    .sort((a, b) => (+b.parcelas || 1) - (+a.parcelas || 1))[0];
  if (!sem) return "";
  return sem.valor_parcela ? `${sem.parcelas}x de ${sem.valor_parcela} sem juros` : `em até ${sem.parcelas}x sem juros`;
}

export function textoPlano(p) {
  const n = Number(p.parcelas) || 1;
  if (n === 1) return `À VISTA ${p.valor_parcela || p.total}`;
  const v = p.valor_parcela ? ` ${p.valor_parcela}` : "";
  return `${n}X${v}${p.juros ? " COM JUROS" : " SEM JUROS"}${p.valor_entrada ? " (1ª " + p.valor_entrada + ")" : ""}`;
}

/** Uma linha por forma de pagamento, no formato usado no layout B. */
export function linhasPagamento(op) {
  const grupos = new Map();
  for (const p of (op.pagamentos || []).filter((p) => p.sel)) {
    const f = String(p.forma || "PAGAMENTO").toUpperCase().trim();
    if (!grupos.has(f)) grupos.set(f, []); grupos.get(f).push(p);
  }
  return [...grupos].map(([f, ps]) => f + ": " + ps.sort((a, b) => (+a.parcelas || 1) - (+b.parcelas || 1)).map(textoPlano).join(" · "));
}

export function textoServicos(op, servicos = SERVICOS) {
  const sim = servicos.filter(([k]) => op[k] === true).map(([, r]) => r);
  return sim.length ? sim.join(", ") : "Nenhum";
}

/** Coberturas iguais em todas as seguradoras incluídas e coberturas que mudam entre elas. */
export function compararCoberturas(dados) {
  const segs = ordenadas(dados);
  const iguais = [], diferentes = [];
  const perfil = perfilProduto(dados), lista = [...perfil.coberturas, ["servicos", "Serviços inclusos"]];
  for (const [k, rotulo] of lista) {
    // No Empresarial, limite e franquia precisam bater para a linha contar como igual
    const valores = segs.map((s) => (k === "servicos" ? textoServicos(opcaoAtual(s), perfil.servicos)
      : (dados.produto || "auto") !== "auto" ? [opcaoAtual(s)[k] || "", opcaoAtual(s)["f_" + k] || ""].join("|") : opcaoAtual(s)[k] || ""));
    if (valores.every((v) => !v)) continue;
    const auto = (dados.produto || "auto") === "auto"; // regra de "Danos materiais/corporais" e APP só do Auto
    const distintos = new Set(valores.map((v) => (auto && (k.startsWith("danos") || k === "app") ? String(parseBRL(v)) + norm(v).replace(/[0-9]/g, "") : norm(v))));
    if (segs.length > 1 && distintos.size === 1 && k !== "franquia") iguais.push({ k, rotulo, valor: valores[0] });
    else diferentes.push({ k, rotulo, valores });
  }
  return { segs, iguais, diferentes };
}

/** Avisos de comparação desigual: não bloqueiam a emissão, mas o consultor deve saber. */
export function avisosComparacao(dados) {
  const segs = incluidas(dados);
  if (segs.length < 2) return [];
  const avisos = [];
  if ((dados.produto || "auto") !== "auto") {
    const semPreco = segs.filter((s) => isNaN(preco(s))).map((s) => s.nome);
    return semPreco.length ? [`Sem preço total: ${semPreco.join(", ")}.`] : [];
  }
  const tipos = new Map(segs.map((s) => [s.nome, tipoFranquia(opcaoAtual(s).franquia)]));
  if (new Set([...tipos.values()].filter(Boolean)).size > 1)
    avisos.push("Tipos de franquia diferentes: " + [...tipos].filter(([, t]) => t).map(([n, t]) => `${n} ${t}`).join(", ") + ".");
  // Compara só o percentual ou o valor: a descrição entre parênteses ("100% (COMPREENSIVA)") não é diferença de FIPE.
  const fipes = new Set(segs.map((s) => norm(String(opcaoAtual(s).fipe || "").replace(/\s*\(.*$/, ""))).filter(Boolean));
  if (fipes.size > 1) avisos.push("O percentual da FIPE ou o valor determinado muda entre as seguradoras.");
  const semPreco = segs.filter((s) => isNaN(preco(s))).map((s) => s.nome);
  if (semPreco.length) avisos.push(`Sem preço total: ${semPreco.join(", ")}.`);
  return avisos;
}

/** Resumo gravado com cada versão, usado na lista de cotações. */
export function resumo(dados) {
  const segs = ordenadas(dados);
  const rec = dados.seguradoras.find((s) => s.id === dados.recomendada);
  const menor = segs.find((s) => !isNaN(preco(s)));
  return {
    cliente: dados.comum.segurado || "", placa: (dados.produto || "auto") !== "auto" ? "" : dados.comum.placa || "",
    veiculo: (dados.produto || "auto") !== "auto" ? [dados.comum.atividade || dados.comum.tipo_imovel, dados.comum.endereco?.split(" - ").pop()].filter(Boolean).join(" · ") : dados.comum.veiculo || "",
    seguradoras: segs.map((s) => s.nome),
    menor_preco: menor ? { seguradora: menor.nome, valor: brl(preco(menor)) } : null,
    recomendada: rec ? { seguradora: rec.nome, valor: opcaoAtual(rec).premio_total || "" } : null,
  };
}
