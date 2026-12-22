// Leitores automáticos do Seguro Empresarial (1.14): HDI, Allianz, Bradesco, Zurich e Porto Seguro.
// Mesma regra de ouro do Auto: todo valor devolvido é copiado do texto do PDF. As franquias são reescritas em poucas
// palavras (franquiaTexto), mantendo os números. Validado contra PDFs reais fora do projeto (LGPD); os testes usam
// cotações fictícias que imitam cada layout.
import { CHAVES_COBERTURA, chaveCobertura, extracaoEmpresarial, franquiaTexto, opcaoEmpresarial, servicosDaLista } from "../empresarial.js?v=1.14.1";
import { DINHEIRO, R, achar, data, datas, num, resumirPagamentos, rx, sem, tipoSeguro, up } from "./base.js?v=1.14.1";

const DIN_G = /\d{1,3}(?:\.\d{3})*,\d{2}/g;
const limpo = (s) => String(s || "").replace(/\s+/g, " ").trim();

/**
 * Linhas da tabela de coberturas entre i0 e i1. Junta nomes quebrados em duas linhas (texto acima e abaixo da linha
 * com os valores) e textos de franquia que continuam nas linhas seguintes.
 * @param cfg { nomeMax: x máximo da coluna do nome, lmi: [x0, x1] da coluna do limite, ignorar: linhas de cabeçalho }
 * @returns [{ nome, cels (células à direita do nome), antes, depois (textos de franquia soltos), sufixo }]
 */
export function tabelaCoberturas(doc, i0, i1, { nomeMax, lmi, ignorar = /^\s*$/ }) {
  const L = doc.linhas.slice(i0, i1).filter((l) => !/^--- Página/.test(l.texto) && !ignorar.test(l.texto)).map((l) => ({ ...l }));
  const temLmi = (l) => !!l && l.celulas.some((c) => c.x >= lmi[0] && c.x <= lmi[1] && DINHEIRO.test(c.s));
  const nomes = (l) => l.celulas.filter((c) => c.x < nomeMax);
  const soNome = (l) => !!l && !temLmi(l) && l.celulas.length > 0 && l.celulas.every((c) => c.x < nomeMax);
  const soDireita = (l) => !!l && !temLmi(l) && l.celulas.length > 0 && l.celulas.every((c) => c.x >= nomeMax);
  const txt = (cs) => cs.map((c) => c.s).join(" ");
  const rows = []; let buffer = [];
  for (let k = 0; k < L.length; k++) {
    const l = L[k];
    if (temLmi(l)) {
      let nome = txt(nomes(l)), x = nomes(l)[0]?.x ?? null;
      if (!nome && soNome(L[k - 1]) && !L[k - 1].usado) {
        nome = txt(L[k - 1].celulas); x = L[k - 1].celulas[0].x; L[k - 1].usado = true;
        // A linha de baixo completa o nome, a não ser que seja o começo do nome seguinte (também quebrado)
        const p = L[k + 1], pp = L[k + 2];
        if (soNome(p) && !(temLmi(pp) && !nomes(pp).length)) { nome += " " + txt(p.celulas); p.usado = true; }
      }
      rows.push({ nome: limpo(nome), x, cels: l.celulas.filter((c) => c.x >= nomeMax), antes: buffer, depois: [], sufixo: "" });
      buffer = [];
    } else if (soDireita(l)) {
      const ult = rows[rows.length - 1];
      const fim = ult ? txt(ult.cels) + " " + ult.depois.join(" ") : "";
      if (ult && !buffer.length && !/\.\s*$/.test(fim)) ult.depois.push(txt(l.celulas));
      else buffer.push(txt(l.celulas));
    } else if (soNome(l) && !l.usado) {
      const prox = L[k + 1];
      if (temLmi(prox) && !nomes(prox).length) continue; // começo do nome da linha seguinte
      const ult = rows[rows.length - 1];
      if (ult) ult.sufixo = limpo(ult.sufixo + " " + txt(l.celulas));
    }
  }
  return rows;
}

/** Monta a opção a partir das linhas da tabela: cada nome vira a chave da cobertura; o que não é comparado vai para "outras". */
function opcaoDeLinhas(rows, { valor, franquia }) {
  const o = opcaoEmpresarial({ nome: "Empresarial" }), outras = [];
  for (const r of rows) {
    const k = chaveCobertura(r.nome);
    if (k === "assistencia") { if (!o.assistencia) o.assistencia = up(r.nome); continue; }
    if (!k) { if (r.nome && !/VALOR EM RISCO/i.test(sem(r.nome))) outras.push(limpo(r.nome)); continue; }
    if (o[k]) { outras.push(limpo(r.nome)); continue; }
    o[k] = valor(r); o["f_" + k] = franquia(r, k);
  }
  if (outras.length) o.outras_coberturas = outras.join("; ");
  return o;
}

const celEm = (r, x0, x1) => r.cels.find((c) => c.x >= x0 && c.x <= x1)?.s?.trim() || "";
const pi = (r) => { const m = r.sufixo.match(/P\.?\s*I\.?\s*:?\s*(.+)/i); return m ? ` (${up(m[1])})` : ""; };

/** Resultado da leitura: uma seguradora com uma opção. */
function resultado(comum, seguradora, numero, o, pagamentos) {
  o.pagamentos = pagamentos;
  return extracaoEmpresarial({ ...comum, seguradoras: [{ seguradora, numero_cotacao: numero, opcoes: [o] }], alertas: [] });
}

// ---------- HDI ----------
export const hdiEmpresarial = {
  id: "hdi-empresarial", nome: "HDI Empresarial",
  detecta: (doc) => /HDI EMPRESARIAL/.test(doc.texto) && /COBERTURAS CONTRATADAS/.test(doc.texto),
  ler(doc) {
    const t = doc.texto;
    const end = [rx(doc, /Endereço:\s*(.+?)\s{3}Nro:/), rx(doc, /Nro:\s*(\d+)/)].filter(Boolean).join(", ");
    const local = [end, rx(doc, /Bairro:\s*(.+?)\s{3}Cidade:/), [rx(doc, /Cidade:\s*(.+?)\s{3}UF:/), rx(doc, /UF:\s*([A-Z]{2})\b/)].filter(Boolean).join("/")].filter(Boolean).join(" - ");
    const comum = {
      segurado: up(rx(doc, /Segurado:\s*(.+)/)), cnpj: rx(doc, /CPF\/CNPJ:\s*([\d./-]+)/),
      atividade: up(rx(doc, /Ocupação:\s*(?:\d+\s*-\s*)?(.+)/)), endereco: up(local), construcao: up(rx(doc, /Construção:\s*(.+)/)),
      valor_risco: R(rx(doc, /Valor em risco D\. Materiais:\s*(R\$\s*[\d.,]+)/)), lucros_cessantes: R(rx(doc, /Valor em risco L\. Cessante:\s*(R\$\s*[\d.,]+)/)),
      vigencia_inicio: datas(rx(doc, /Vigência:\s*(.+?até\s*\d{2}\/\d{2}\/\d{4})/))[0] || "", vigencia_fim: datas(rx(doc, /Vigência:\s*(.+?até\s*\d{2}\/\d{2}\/\d{4})/))[1] || "",
      data_cotacao: data(rx(doc, /Data do Cálculo:\s*(\d{2}\/\d{2}\/\d{4})/)), validade_cotacao: data(rx(doc, /validade de \d+ dia\(s\), até\s*(\d{2}\/\d{2}\/\d{4})/)),
      tipo: tipoSeguro(rx(doc, /Tipo de Seguro:\s*(.+)/)),
    };
    // Coberturas: a tabela da página 2 (a da página 1 é só o cabeçalho)
    const cabs = doc.linhas.map((l, i) => (/^Coberturas\s+L\.M\.I/.test(l.texto) ? i : -1)).filter((i) => i >= 0);
    const i0 = cabs[cabs.length - 1] + 1, i1 = achar(doc, /PRÊMIO LÍQUIDO DO LOCAL/, i0);
    const rows = tabelaCoberturas(doc, i0, i1 < 0 ? i0 : i1, { nomeMax: 240, lmi: [270, 340] });
    // Franquias: tabela "Participação obrigatória" (pode continuar na página seguinte)
    const franq = {}; let atual = null;
    const f0 = achar(doc, /PARTICIPAÇÃO OBRIGATÓRIA/), f1 = achar(doc, /^BENEFÍCIOS|^OBSERVAÇÕES/, f0);
    for (const l of doc.linhas.slice(f0 + 1, f1 < 0 ? undefined : f1)) {
      if (/^(--- Página|HDI |Orçamento:|Segurado:|PARTICIPAÇÃO|Coberturas\s+Franquias)/.test(l.texto)) continue;
      const nome = l.celulas.filter((c) => c.x < 240).map((c) => c.s).join(" "), fr = l.celulas.filter((c) => c.x >= 240).map((c) => c.s).join(" ");
      const k = chaveCobertura(nome);
      if (k && (!atual || k !== atual.k || nome)) { atual = { k, t: fr }; if (!franq[k]) franq[k] = atual; }
      else if (atual) atual.t = limpo(atual.t + " " + fr);
    }
    const o = opcaoDeLinhas(rows, {
      valor: (r) => R(celEm(r, 270, 340)) + (/MESES/i.test(celEm(r, 500, 600)) ? ` (${up(celEm(r, 500, 600))})` : ""),
      franquia: (r, k) => franquiaTexto(franq[k]?.t),
    });
    // Assistência: linha sem limite (traço) na tabela de coberturas
    if (!o.assistencia) o.assistencia = up(rx(doc, /^(Assist[eê]ncia [^\n]+?)\s{3}-/m));
    // Pagamento: colunas Cartão de crédito, Débito (1ª no ato) e Carnê (1ª a 7 dias)
    const p0 = achar(doc, /^Opções de Pagamento/);
    const linhasPag = p0 < 0 ? [] : doc.linhas.slice(p0).filter((l) => /^\d+x\b/.test(l.texto));
    const coluna = (x0, x1) => linhasPag.map((l) => ({ n: parseInt(l.texto, 10), parcela: l.celulas.find((c) => c.x >= x0 && c.x <= x1)?.s || "" })).filter((i) => DINHEIRO.test(i.parcela));
    const cartao = coluna(60, 120), debito = coluna(150, 200), carne = coluna(490, 560);
    o.premio_total = R((cartao[0] || debito[0] || carne[0])?.parcela);
    const pag = [...resumirPagamentos("Cartão de crédito", cartao, o.premio_total), ...resumirPagamentos("Débito em conta", debito, o.premio_total), ...resumirPagamentos("Carnê", carne, o.premio_total)];
    return resultado(comum, "HDI", rx(doc, /Orçamento:\s*(\d+)/), o, pag);
  },
};

// ---------- Allianz ----------
export const allianzEmpresarial = {
  id: "allianz-empresarial", nome: "Allianz Empresa",
  detecta: (doc) => /Allianz Empresa/i.test(doc.texto) && /COBERTURAS\/\s*RISCOS COBERTOS/.test(doc.texto),
  ler(doc) {
    const iVal = achar(doc, /Válida até:/);
    const lucro = rx(doc, /Perda de Lucro Bruto:\s*([\d.,]+)/), periodo = rx(doc, /Período Indenitário:\s*(\d+\s*meses)/i);
    const vig = datas(rx(doc, /Vigência:\s*(das .+)/));
    const comum = {
      segurado: up(doc.linhas[iVal + 1]?.texto || ""), cnpj: rx(doc, /CNPJ:\s*([\d./-]+)/),
      atividade: up(rx(doc, /Atividade:\s*(.+?)(?:\s{3}|$)/m)), endereco: up(rx(doc, /Endereço do local segurado:\s*(.+)/)),
      construcao: up(rx(doc, /Tipo de construção:\s*(.+)/)), valor_risco: R(rx(doc, /Danos Materiais:\s*([\d.,]+)/)),
      lucros_cessantes: R(lucro) && num(lucro) > 0 ? R(lucro) + (periodo ? ` (${up(periodo)})` : "") : "",
      vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "", data_cotacao: data(rx(doc, /Cotação Criada em:\s*(\d{2}\/\d{2}\/\d{4})/)),
      validade_cotacao: data(rx(doc, /Válida até:\s*(\d{2}\/\d{2}\/\d{4})/)), tipo: tipoSeguro(rx(doc, /Tipo de seguro:\s*(.+?)(?:\s{3}|$)/m)),
    };
    // Coberturas: a partir do segundo cabeçalho (página 2); as linhas de grupo (mais à esquerda, sem franquia) ficam de fora
    const cabs = doc.linhas.map((l, i) => (/COBERTURAS\/\s*RISCOS COBERTOS/.test(l.texto) ? i : -1)).filter((i) => i >= 0);
    const i0 = cabs[cabs.length - 1] + 1, i1 = achar(doc, /^% - corresponde/, i0);
    const rows = tabelaCoberturas(doc, i0, i1 < 0 ? i0 + 80 : i1, { nomeMax: 260, lmi: [280, 330], ignorar: /^(Franquia|de Indenização|Página \d)/ })
      .filter((r) => r.x == null || r.x > 45);
    const o = opcaoDeLinhas(rows, {
      valor: (r) => R(celEm(r, 280, 330)) + (r.nome.match(/LUCRO/i) && periodo ? ` (${up(periodo)})` : ""),
      franquia: (r) => {
        const p = celEm(r, 430, 460), v = celEm(r, 500, 540), semF = r.cels.some((c) => /Sem Franquia/i.test(c.s));
        if (semF) return "Sem franquia";
        if (/^\d+$/.test(p) && DINHEIRO.test(v)) return `${p}%, mín. R$ ${v}`;
        return franquiaTexto(v);
      },
    });
    o.assistencia = up(rx(doc, /\d+\s*-\s*(Allianz Assist[eê]ncia[^.\n]*)/)) || o.assistencia;
    // Pagamento: débito em conta e boleto, "1+N" = N+1 parcelas
    o.premio_total = R(rx(doc, /Prêmio Total \(R\$\):\s*([\d.,]+)/));
    const deb = [], bol = [];
    for (const l of doc.linhas) {
      const m = l.texto.match(/^(1x|1\+(\d+))\s+([\d.]+)%\s+R\$\s+([\d.,]+)\s+R\$\s+([\d.,]+)\s+R\$\s+([\d.,]+)\s+R\$\s+([\d.,]+)/);
      if (!m) continue;
      // Com ou sem juros pelo "total a pagar" de cada forma (a taxa da tabela não vale para todas as formas)
      const n = m[2] ? +m[2] + 1 : 1;
      deb.push({ n, parcela: m[4], total: m[5] }); bol.push({ n, parcela: m[6], total: m[7] });
    }
    const pag = [...resumirPagamentos("Débito em conta", deb, o.premio_total), ...resumirPagamentos("Boleto", bol, o.premio_total)];
    return resultado(comum, "Allianz", rx(doc, /Nº\.?\s*da Cotação:\s*(\d+)/), o, pag);
  },
};

// ---------- Bradesco ----------
export const bradescoEmpresarial = {
  id: "bradesco-empresarial", nome: "Bradesco Empresarial",
  detecta: (doc) => /Bradesco Auto\/Re/i.test(doc.texto) && /LIMITES MÁXIMOS DE GARANTIA POR COBERTURA/i.test(doc.texto),
  ler(doc) {
    // Nome e valor às vezes vêm grudados na mesma célula ("Despesa De ... Documentos R$ 20.000,00"): separa.
    const linhas = doc.linhas.map((l) => {
      const c0 = l.celulas[0], m = c0?.s.match(/^(.+?)\s+(R\$\s*[\d.]+,\d{2})$/);
      return m ? { ...l, celulas: [{ ...c0, s: m[1] }, { x: 250, x2: 300, s: m[2] }, ...l.celulas.slice(1)] } : l;
    });
    const d = { ...doc, linhas };
    const prox = (re, n = 1) => { const i = achar(d, re); return i < 0 ? null : d.linhas[i + n]; };
    const razao = prox(/^Razão Social:/), razao2 = prox(/^Razão Social:/, 2);
    const rua = prox(/^Cep:\s+Rua:/), bairro = prox(/^Bairro:\s+Cidade:/);
    const c = (l, i) => l?.celulas?.[i]?.s?.trim() || "";
    const vig = [...datas(rx(d, /Vigência do Seguro:\s*(.+)/)), ...datas(d.linhas[achar(d, /Vigência do Seguro:/) + 1]?.texto || "")];
    const comum = {
      segurado: up([c(razao, 0), razao2 && razao2.celulas.length === 1 ? c(razao2, 0) : ""].join(" ")), cnpj: c(razao, 1),
      atividade: up(prox(/^Atividade:$/)?.texto || ""),
      endereco: up([[c(rua, 1), c(rua, 2)].filter(Boolean).join(", "), c(bairro, 0), [c(bairro, 1), c(bairro, 2)].filter(Boolean).join("/")].filter(Boolean).join(" - ")),
      construcao: /tipo de construção é alvenaria\?\s*Sim/i.test(d.texto) ? "ALVENARIA" : "",
      valor_risco: R(prox(/^Valor em risco declarado de danos materiais/)?.texto), lucros_cessantes: "",
      vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "", data_cotacao: data(rx(d, /Data\/Hora:\s*(\d{2}\/\d{2}\/\d{4})/)),
      validade_cotacao: "", validade_dias: parseInt(rx(d, /Validade Cotação:\s*(\d+)\s*dias/), 10) || null, tipo: "",
    };
    const i0 = achar(d, /^Coberturas\s+LMGCC/) + 1, i1 = achar(d, /^Somatório dos LMGCC/, i0);
    const rows = tabelaCoberturas(d, i0, i1, { nomeMax: 240, lmi: [240, 300],
      ignorar: /^(Data da impressão|Ambiente:|Empresarial |Bradesco Auto|CNPJ:|Cód\.|Registro Produto|Sub-Ramo|Coberturas\s+LMGCC)/ });
    const notaA = rx(d, /\(a\)\s*Básica:\s*(.+)/);
    const o = opcaoDeLinhas(rows, {
      valor: (r) => R(celEm(r, 240, 300)) + pi(r),
      franquia: (r) => {
        const pos = celEm(r, 320, 400), fr = celEm(r, 400, 480);
        if (/\(a\)/.test(pos + fr)) return franquiaTexto(notaA);
        if (/n[aã]o h[aá]/i.test(pos) && /n[aã]o h[aá]/i.test(fr)) return "Sem franquia";
        if (/%/.test(pos) && DINHEIRO.test(fr)) return `${parseFloat(pos)}%, mín. R$ ${fr}`;
        if (DINHEIRO.test(fr)) return `R$ ${fr.match(DINHEIRO)[0]}`;
        return franquiaTexto(pos + " " + fr);
      },
    });
    // Assistências: lista "Principais Serviços de Assistências" (duas colunas)
    const a0 = achar(d, /Principais Serviços de Assist/), a1 = achar(d, /^CLÁUSULAS RATIFICADAS/, a0);
    if (a0 >= 0) { Object.assign(o, servicosDaLista(d.linhas.slice(a0 + 1, a1 < 0 ? a0 + 12 : a1).map((l) => l.texto).join("\n"))); o.assistencia = "SERVIÇOS DE ASSISTÊNCIA BRADESCO"; }
    o.premio_total = R(rx(d, /Prêmio total\s+(R\$\s*[\d.,]+)/));
    // Pagamento "com entrada": 1ª parcela, demais parcelas e prêmio total por quantidade de parcelas
    const itens = [];
    for (const l of d.linhas) {
      const m = l.texto.match(/^(\d+)x\s+R\$\s*([\d.,]+)\s+(?:--|R\$\s*([\d.,]+))\s+R\$\s*([\d.,]+)/);
      if (m) itens.push({ n: +m[1], parcela: m[3] || m[2], entrada: m[3] ? m[2] : "", total: m[4] });
    }
    return resultado(comum, "Bradesco", rx(d, /Nº Cotação:\s*(\d+)/), o, resumirPagamentos("Pagamento com entrada", itens, o.premio_total));
  },
};

// ---------- Zurich ----------
export const zurichEmpresarial = {
  id: "zurich-empresarial", nome: "Zurich Empresa",
  detecta: (doc) => /Zurich Empresa/i.test(doc.texto) && /Coberturas \(Valores Expressos em Reais\)/.test(doc.texto),
  ler(doc) {
    const prox = (re, n = 1) => { const i = achar(doc, re); return i < 0 ? null : doc.linhas[i + n]; };
    const c = (l, i) => l?.celulas?.[i]?.s?.trim() || "";
    // Linha com número, data e versão (logo abaixo do cabeçalho, que vem quebrado) e, embaixo dela, a validade
    const iCab = achar(doc, /^Número da Cotação/), iNum = iCab < 0 ? -1 : achar(doc, /^\d{6,}\s/, iCab);
    const linhaNum = iNum < 0 ? null : doc.linhas[iNum], linhaVal = iNum < 0 ? null : doc.linhas[iNum + 1];
    const seg = prox(/^Segurado\s+CNPJ/), item = prox(/^Classe de Construção/), tipo = prox(/^Tipo de Seguro/);
    const rua = prox(/^Endereço do Risco/), bairro = prox(/^Bairro\s+Cidade/);
    const vig = datas(rx(doc, /Das 24 horas do dia (.+)/));
    const comum = {
      segurado: up(c(seg, 0)), cnpj: c(seg, 1), atividade: up(c(item, 1)), construcao: up(c(item, 0)),
      endereco: up([[c(rua, 0), c(rua, 1)].filter(Boolean).join(", "), c(bairro, 0), [c(bairro, 1), c(bairro, 2)].filter(Boolean).join("/")].filter(Boolean).join(" - ")),
      valor_risco: R(c(tipo, tipo?.celulas?.length - 1)), lucros_cessantes: "",
      vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "", data_cotacao: data(c(linhaNum, 1)),
      validade_cotacao: data(linhaVal?.texto || ""), tipo: tipoSeguro(c(tipo, 0)),
    };
    const i0 = achar(doc, /^Coberturas \(Valores Expressos em Reais\)/) + 1, i1 = achar(doc, /^--- Página|^Prêmio Líquido/, i0);
    const rows = tabelaCoberturas(doc, i0, i1, { nomeMax: 260, lmi: [265, 320], ignorar: /^(Limite Máximo de|Franquia:|Indenização:)/ });
    const o = opcaoDeLinhas(rows, { valor: (r) => R(celEm(r, 265, 320)), franquia: (r) => franquiaTexto(r.cels.filter((cc) => cc.x >= 400).map((cc) => cc.s).join(" ")) });
    const iDem = achar(doc, /^Prêmio Líquido\s+Assistência 24 Horas/);
    const dem = iDem < 0 ? null : doc.linhas.slice(iDem + 1, iDem + 4).find((l) => DINHEIRO.test(l.texto));
    o.premio_total = R((dem?.texto.match(DIN_G) || []).pop());
    // Pagamento: "1ª a vista" = 1x; "1+N" = N+1; "0+N" (1ª em 30 dias) = N
    const formas = new Map();
    for (const l of doc.linhas) {
      const cond = c(l, 0), m = cond.match(/^(1ª a vista|1\+(\d+)|0\+(\d+))/);
      if (!m || l.celulas.length < 5) continue;
      const n = m[2] ? +m[2] + 1 : m[3] ? +m[3] : 1, vals = l.celulas.slice(1).map((x) => x.s);
      const forma = (/Boleto/i.test(cond) ? "Boleto" : "Débito em conta") + (m[3] ? " (1ª em 30 dias)" : "");
      const it = { n, parcela: n > 1 ? vals[1] : vals[0], entrada: n > 1 && vals[0] !== vals[1] ? vals[0] : "", total: vals[2], juros: parseFloat(String(vals[3]).replace(",", ".")) > 0 };
      if (!formas.has(forma)) formas.set(forma, []); formas.get(forma).push(it);
    }
    const pag = [...formas].flatMap(([f, its]) => resumirPagamentos(f, its, o.premio_total));
    return resultado(comum, "Zurich", rx(doc, /COTAÇÃO DE SEGURO Nº\s*(\d+)/), o, pag);
  },
};

// ---------- Porto Seguro ----------
export const portoEmpresarial = {
  id: "porto-empresarial", nome: "Porto Seguro Empresa",
  detecta: (doc) => /PORTO SEGURO CIA DE SEGUROS GERAIS/.test(doc.texto) && /EMPRESA/.test(doc.texto) && /^COBERTURA\s+L\.M\.I\./m.test(doc.texto),
  ler(doc) {
    const prox = (re, n = 1) => { const i = achar(doc, re); return i < 0 ? null : doc.linhas[i + n]; };
    const c = (l, i) => l?.celulas?.[i]?.s?.trim() || "";
    const cab = doc.linhas.find((l) => /PORTO SEGURO CIA DE SEGUROS GERAIS/.test(l.texto));
    const prop = prox(/^RAZÃO SOCIAL\s+TIPO DE PESSOA/), rua = prox(/^LOCAL DE RISCO\s+NÚMERO/), cid = prox(/^CEP\s+COMPLEMENTO/);
    const comum = {
      segurado: up(c(prop, 0)), cnpj: c(prop, prop?.celulas?.length - 1),
      atividade: up(rx(doc, /ATIVIDADE DO LOCAL:\s*(.+)/)), construcao: "",
      endereco: up([[c(rua, 0), c(rua, 1)].filter(Boolean).join(", "), c(rua, 2), [cid?.celulas?.slice(-2).map((x) => x.s).join("/")].join("")].filter(Boolean).join(" - ")),
      valor_risco: R(rx(doc, /VALOR EM RISCO DECLARADO\s+(R\$\s*[\d.,]+)/)), lucros_cessantes: "",
      vigencia_inicio: data(prox(/VIGÊNCIA DAS/)?.texto || ""), vigencia_fim: data(prox(/ATE AS 23:59 DO DIA/)?.texto || ""),
      data_cotacao: datas(cab?.texto || "")[0] || "", validade_cotacao: "",
      validade_dias: parseInt(rx(doc, /VALIDADE DE (\d+)/i), 10) || null, tipo: tipoSeguro(prox(/TIPO DE SEGURO:/)?.texto || ""),
    };
    const i0 = achar(doc, /^COBERTURA\s+L\.M\.I\./) + 1, i1 = achar(doc, /^CLÁUSULA DE SERVIÇOS|^\d+NC|PÁGINA \d+ de/, i0);
    const rows = tabelaCoberturas(doc, i0, i1, { nomeMax: 240, lmi: [240, 300] });
    const o = opcaoDeLinhas(rows, { valor: (r) => R(celEm(r, 240, 300)),
      franquia: (r) => franquiaTexto([...r.antes, ...r.cels.filter((x) => x.x >= 370).map((x) => x.s), ...r.depois].join(" ")) });
    // Assistência: plano e serviços da "Cláusula de serviços"
    const s0 = achar(doc, /^CLÁUSULA DE SERVIÇOS/), sSin = achar(doc, /^SERVIÇOS DE SINISTRO/, s0), s1 = achar(doc, /^CLÁUSULAS PARTICULARES/, s0);
    if (s0 >= 0) {
      o.assistencia = up(c(doc.linhas[s0 + 1], 0).replace(/\s*-\s*REDE.*$/i, ""));
      const lista = (a, b) => doc.linhas.slice(a, b < 0 ? a + 40 : b).map((l) => l.texto).join("\n");
      Object.assign(o, servicosDaLista(lista(s0 + 1, sSin >= 0 ? sSin : s1), sSin >= 0 ? lista(sSin + 1, s1) : ""));
    }
    o.premio_total = R((prox(/^PRÊMIO LÍQUIDO COBERTURAS.*I\.O\.F\./)?.texto.match(DIN_G) || []).pop());
    // Pagamento: "N x FORMA   R$ 1ª   R$ demais   R$ juros ..."
    const NOMES = [[/ADC/, "Débito em conta"], [/BOLETO/, "Boleto"], [/CARTAO PORTO/, "Cartão Porto Seguro"], [/CARTAO/, "Cartão de crédito"]];
    const formas = new Map();
    for (const l of doc.linhas) {
      const m = l.texto.match(/^(\d+) x (.+?)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)/);
      if (!m) continue;
      const forma = NOMES.find(([re]) => re.test(sem(m[2]).toUpperCase()))?.[1] || up(m[2]), n = +m[1];
      const it = { n, parcela: n > 1 ? m[4] : m[3], entrada: n > 1 && m[3] !== m[4] ? m[3] : "", juros: num(m[5]) > 0 };
      if (!formas.has(forma)) formas.set(forma, []); formas.get(forma).push(it);
    }
    const pag = [...formas].flatMap(([f, its]) => resumirPagamentos(f, its, o.premio_total));
    return resultado(comum, "Porto Seguro", c(cab, cab?.celulas?.length - 1), o, pag);
  },
};

export const LEITORES_EMPRESARIAL = [hdiEmpresarial, allianzEmpresarial, bradescoEmpresarial, zurichEmpresarial, portoEmpresarial];

/** Campos essenciais: sem eles a leitura é parcial e o consultor decide entre completar à mão ou ler pelo Claude. */
function faltantesEmpresarial(d) {
  const o = d.seguradoras?.[0]?.opcoes?.[0] || {}, f = [];
  if (!o.premio_total) f.push("premio_total");
  if (!o.incendio) f.push("incendio");
  if (!o.pagamentos?.length) f.push("pagamentos");
  if (!d.vigencia_inicio || !d.vigencia_fim) f.push("vigencia");
  if (!d.segurado) f.push("segurado");
  return f;
}
const ROTULOS = { premio_total: "preço total", incendio: "cobertura de incêndio", pagamentos: "formas de pagamento", vigencia: "vigência", segurado: "segurado" };

/** Como lerPorRegras do Auto, para PDFs de seguro empresarial. */
export function lerEmpresarialPorRegras(doc) {
  const leitor = LEITORES_EMPRESARIAL.find((l) => { try { return l.detecta(doc); } catch { return false; } });
  if (!leitor) return null;
  let dados;
  try { dados = leitor.ler(doc); } catch (e) { console.error(e); return { leitor, dados: null, parcial: true, faltam: ["erro no leitor"], recuperados: [], cobertura: { ok: 0, total: 1 } }; }
  const faltam = faltantesEmpresarial(dados);
  const o = dados.seguradoras[0].opcoes[0];
  const ok = CHAVES_COBERTURA.filter((k) => o[k]).length;
  dados.alertas = [
    `Lido automaticamente pelo leitor ${leitor.nome}.`,
    ...(faltam.length ? [`Não encontrado no PDF: ${faltam.map((k) => ROTULOS[k] || k).join(", ")}.`] : []),
    ...(o.outras_coberturas ? [`Coberturas do PDF fora da comparação: ${o.outras_coberturas}.`] : []),
  ];
  return { leitor, dados, parcial: faltam.length > 0, faltam, recuperados: [], cobertura: { ok, total: CHAVES_COBERTURA.length } };
}
