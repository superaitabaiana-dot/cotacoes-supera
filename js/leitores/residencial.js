// Leitores automáticos do Seguro Residencial (1.15): HDI, Zurich, Mapfre, Allianz, Porto Seguro, Yelum e Bradesco.
// Mesma regra de ouro do Auto e do Empresarial: todo valor devolvido é copiado do texto do PDF; as franquias são
// reescritas em poucas palavras, mantendo os números. Validado contra PDFs reais fora do projeto (LGPD); os testes
// usam cotações fictícias que imitam cada layout.
import { CHAVES_RESIDENCIAL, chaveResidencial, extracaoResidencial, opcaoResidencial, servicosResidencial } from "../residencial.js?v=1.15.2";
import { franquiaTexto } from "../empresarial.js?v=1.15.2";
import { tabelaCoberturas } from "./empresarial.js?v=1.15.2";
import { DINHEIRO, R, achar, data, datas, num, resumirPagamentos, rx, sem, tipoSeguro, up } from "./base.js?v=1.15.2";

const DIN_G = /\d{1,3}(?:\.\d{3})*,\d{2}/g;
const limpo = (s) => String(s || "").replace(/\s+/g, " ").trim();
const celEm = (r, x0, x1) => r.cels.find((c) => c.x >= x0 && c.x <= x1)?.s?.trim() || "";
const cel = (l, i) => l?.celulas?.[i]?.s?.trim() || "";
const celX = (l, x0, x1) => l?.celulas?.find((c) => c.x >= x0 && c.x <= x1)?.s?.trim() || "";
const prox = (doc, re, n = 1, de = 0) => { const i = achar(doc, re, de); return i < 0 ? null : doc.linhas[i + n]; };
const textoEntre = (doc, a, b, max = 60) => (a < 0 ? "" : doc.linhas.slice(a, b < 0 ? a + max : b).map((l) => l.texto).join("\n"));

/** Franquia em poucas palavras. Aceita "R$ 350" sem centavos (Yelum) e "Sem Participação Obrigatória". */
export function franquiaRes(s) {
  let t = limpo(s);
  if (!t || t === "-") return "";
  if (/^sem (participa|franquia)|^n[aã]o h[aá]/i.test(t)) return "Sem franquia";
  t = t.replace(/R\$\s*R\$/g, "R$").replace(/R\$\s*(\d{1,3}(?:\.\d{3})*)(?![\d.,])/g, "R$ $1,00");
  const raio = /para queda de raio/i.test(t) ? "Queda de raio: " : "";
  return raio + franquiaTexto(t);
}

/** "Apartamento Habitual", "RESIDENCIA HABITUAL CASA" → tipo do imóvel e uso. */
export function imovel(texto) {
  const t = sem(String(texto || "")).toUpperCase();
  return {
    tipo_imovel: /APART/.test(t) ? "Apartamento" : /CONDOMINIO/.test(t) ? "Casa em condomínio" : /CASA/.test(t) ? "Casa" : "",
    uso: /VERANEIO/.test(t) ? "Veraneio" : /HABITUAL/.test(t) ? "Habitual" : "",
  };
}

/** Monta a opção a partir das linhas da tabela: cada nome vira a chave; o que não é comparado vai para "outras". */
function opcaoDeLinhas(rows, { valor, franquia }, nome = "Residencial") {
  const o = opcaoResidencial({ nome }), outras = [];
  for (const r of rows) {
    const k = chaveResidencial(r.nome);
    if (k === "assistencia") { if (!o.assistencia) o.assistencia = up(r.nome); continue; }
    if (!k) { if (r.nome) outras.push(limpo(r.nome)); continue; }
    const v = valor(r);
    if (!v) continue;
    if (o[k]) { outras.push(limpo(r.nome)); continue; }
    o[k] = v; o["f_" + k] = franquia(r, k);
  }
  if (outras.length) o.outras_coberturas = outras.join("; ");
  return o;
}

function resultado(comum, seguradora, numero, opcoes) {
  return extracaoResidencial({ ...comum, seguradoras: [{ seguradora, numero_cotacao: numero, opcoes }], alertas: [] });
}

// ---------- HDI ----------
export const hdiResidencial = {
  id: "hdi-residencial", nome: "HDI Em Casa",
  detecta: (doc) => /HDI EM CASA/.test(doc.texto) && /COBERTURAS CONTRATADAS/.test(doc.texto),
  ler(doc) {
    const iLoc = achar(doc, /^LOCAL EM RISCO/);
    const rua = [rx(doc, /\n\s*Endereço:\s*(.+?)\s{3}Nro:/), rx(doc, /Nro:\s*(\d+)/)].filter(Boolean).join(", ");
    const lb = iLoc < 0 ? null : doc.linhas.slice(iLoc).find((l) => /^Bairro:/.test(l.texto));
    const bairro = lb ? (lb.texto.match(/Bairro:\s*(.+?)\s{3}/) || [])[1] : "", cidade = lb ? (lb.texto.match(/Cidade:\s*(.+?)\s{3}/) || [])[1] : "";
    const uf = lb ? cel(lb, lb.celulas.length - 1) : "";
    const ocup = rx(doc, /Ocupação:\s*(?:\d+\s*-\s*)?(.+)/), vig = datas(rx(doc, /Vigência:\s*(.+?até\s*\d{2}\/\d{2}\/\d{4})/));
    const comum = {
      segurado: up(rx(doc, /Nome de Registro do Segurado:\s*(.+)/)), endereco: up([rua, bairro, [cidade, uf].filter(Boolean).join("/")].filter(Boolean).join(" - ")),
      ...imovel(ocup), construcao: up(rx(doc, /Construção:\s*(.+)/)), valor_risco: "",
      vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "",
      data_cotacao: data(rx(doc, /Data do Cálculo:\s*(\d{2}\/\d{2}\/\d{4})/)), validade_cotacao: data(rx(doc, /validade de \d+ dia\(s\), até\s*(\d{2}\/\d{2}\/\d{4})/)),
      tipo: tipoSeguro(rx(doc, /Tipo de Seguro:\s*(.+)/)),
    };
    // Coberturas: a tabela começa na página 1 e continua na 2 (com o cabeçalho da página no meio)
    const i0 = achar(doc, /^Coberturas\s+L\.M\.I/) + 1, i1 = achar(doc, /PRÊMIO LÍQUIDO DO LOCAL/, i0);
    const rows = tabelaCoberturas(doc, i0, i1 < 0 ? i0 : i1, { nomeMax: 240, lmi: [270, 340],
      ignorar: /^(HDI |Orçamento:|Nome Social|Nome de Registro|COBERTURAS CONTRATADAS|Coberturas\s+L\.M\.I)/ });
    const franq = {}; let atual = null;
    const f0 = achar(doc, /PARTICIPAÇÃO OBRIGATÓRIA/), f1 = achar(doc, /^BENEFÍCIOS|^OBSERVAÇÕES/, f0);
    for (const l of doc.linhas.slice(f0 + 1, f1 < 0 ? undefined : f1)) {
      if (/^(--- Página|HDI |Orçamento:|Nome |PARTICIPAÇÃO|Coberturas\s+Franquias)/.test(l.texto)) continue;
      const nome = l.celulas.filter((c) => c.x < 240).map((c) => c.s).join(" "), fr = l.celulas.filter((c) => c.x >= 240).map((c) => c.s).join(" ");
      const k = chaveResidencial(nome);
      if (k && nome) { atual = { k, t: fr }; if (!franq[k]) franq[k] = atual; } else if (atual) atual.t = limpo(atual.t + " " + fr);
    }
    const o = opcaoDeLinhas(rows, {
      valor: (r) => R(celEm(r, 270, 340)) + (/MESES/i.test(celEm(r, 500, 600)) ? ` (${up(celEm(r, 500, 600))})` : ""),
      franquia: (r, k) => franquiaRes(franq[k]?.t),
    });
    o.assistencia = up(rx(doc, /^Coberturas de (Assist[eê]ncias? [^\n]+?)\s{3}-/m)) || o.assistencia;
    Object.assign(o, servicosResidencial(textoEntre(doc, f1 + 1, achar(doc, /^HDI Seguros|^--- Página/, f1 + 1), 12)));
    // Pagamento: Cartão de crédito, Débito (1ª no ato) e Carnê (1ª a 7 dias)
    const p0 = achar(doc, /^Opções de Pagamento/);
    const linhasPag = p0 < 0 ? [] : doc.linhas.slice(p0).filter((l) => /^\d+x\b/.test(l.texto));
    const coluna = (x0, x1) => linhasPag.map((l) => ({ n: parseInt(l.texto, 10), parcela: celX(l, x0, x1) })).filter((i) => DINHEIRO.test(i.parcela));
    const cartao = coluna(60, 120), debito = coluna(150, 200), carne = coluna(490, 560);
    o.premio_total = R((cartao[0] || debito[0] || carne[0])?.parcela);
    o.pagamentos = [...resumirPagamentos("Cartão de crédito", cartao, o.premio_total), ...resumirPagamentos("Débito em conta", debito, o.premio_total), ...resumirPagamentos("Carnê", carne, o.premio_total)];
    return resultado(comum, "HDI", rx(doc, /Orçamento:\s*(\d+)/), [o]);
  },
};

// ---------- Zurich ----------
export const zurichResidencial = {
  id: "zurich-residencial", nome: "Zurich Residência",
  detecta: (doc) => /Zurich Resid[eê]ncia/i.test(doc.texto) && /Coberturas \(Valores Expressos em Reais\)/.test(doc.texto),
  ler(doc) {
    const iCab = achar(doc, /^Número da Cotação/), iNum = iCab < 0 ? -1 : achar(doc, /^\d{6,}\s/, iCab);
    const linhaNum = iNum < 0 ? null : doc.linhas[iNum], linhaVal = iNum < 0 ? null : doc.linhas[iNum + 1];
    const seg = prox(doc, /^Segurado\s+CPF/), tipo = prox(doc, /^Tipo de Seguro/), rua = prox(doc, /^Endereço do Risco/), bairro = prox(doc, /^Bairro\s+Cidade/);
    const vig = datas(rx(doc, /Das 24 horas do dia (.+)/));
    const comum = {
      segurado: up(cel(seg, 0)), ...imovel(cel(prox(doc, /^Número do Item\s+Tipo de Residência/), 1)), construcao: "",
      endereco: up([[cel(rua, 0), cel(rua, 1)].filter(Boolean).join(", "), cel(bairro, 0), [cel(bairro, 1), cel(bairro, 2)].filter(Boolean).join("/")].filter(Boolean).join(" - ")),
      valor_risco: R(cel(tipo, tipo?.celulas?.length - 1)),
      vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "", data_cotacao: data(cel(linhaNum, 1)),
      validade_cotacao: data(linhaVal?.texto || ""), tipo: tipoSeguro(cel(tipo, 0)),
    };
    const i0 = achar(doc, /^Coberturas \(Valores Expressos em Reais\)/) + 1, i1 = achar(doc, /^--- Página|^Prêmio Líquido\s+\d/, i0);
    const rows = tabelaCoberturas(doc, i0, i1, { nomeMax: 260, lmi: [265, 320], ignorar: /^(Limite Máximo de|Prêmio Líquido:|Franquia:|Indenização:)/ });
    const o = opcaoDeLinhas(rows, { valor: (r) => (num(celEm(r, 265, 320)) > 0 ? R(celEm(r, 265, 320)) : ""), franquia: (r) => franquiaRes(r.cels.filter((c) => c.x >= 400).map((c) => c.s).join(" ")) });
    const as = rows.find((r) => chaveResidencial(r.nome) === "assistencia");
    if (as) o.assistencia = up(as.nome);
    Object.assign(o, servicosResidencial(textoEntre(doc, achar(doc, /^Indicação de Mão de Obra/), achar(doc, /^Demonstrativo do Prêmio/))));
    o.premio_total = R((prox(doc, /^Prêmio Líquido\s+Adicional de Fracionamento/)?.texto.match(DIN_G) || []).pop());
    // Pagamento: "1ª a vista" = 1x; "1+N" = N+1; "0+N" (1ª em 30 dias) = N
    const formas = new Map();
    for (const l of doc.linhas) {
      const cond = cel(l, 0), m = cond.match(/^(1[ªº°] a vista|1\+(\d+)|0\+(\d+))/i);
      if (!m || l.celulas.length < 5) continue;
      const n = m[2] ? +m[2] + 1 : m[3] ? +m[3] : 1, vals = l.celulas.slice(1).map((x) => x.s);
      const forma = (/Cart[aã]o/i.test(cond) ? "Cartão de crédito" : /Boleto/i.test(cond) ? "Boleto" : "Débito em conta") + (m[3] ? " (1ª em 30 dias)" : "");
      const it = { n, parcela: n > 1 ? vals[1] : vals[0], entrada: n > 1 && vals[0] !== vals[1] ? vals[0] : "", total: vals[2], juros: parseFloat(String(vals[3]).replace(",", ".")) > 0 };
      if (!formas.has(forma)) formas.set(forma, []); formas.get(forma).push(it);
    }
    o.pagamentos = [...formas].flatMap(([f, its]) => resumirPagamentos(f, its, o.premio_total));
    return resultado(comum, "Zurich", rx(doc, /COTAÇÃO DE SEGURO Nº\s*(\d+)/), [o]);
  },
};

// ---------- Mapfre ----------
export const mapfreResidencial = {
  id: "mapfre-residencial", nome: "MAPFRE Residencial",
  detecta: (doc) => /MAPFRE Residencial/i.test(doc.texto) && /Lim\. Max\. Ind/.test(doc.texto),
  ler(doc) {
    const vig = datas(rx(doc, /Vigência:\s*(\d{2}\/\d{2}\/\d{4}\s*a\s*\d{2}\/\d{2}\/\d{4})/));
    const comum = {
      segurado: up(rx(doc, /Segurado:\s*(.+?)(?:\s{3}|$)/m)), ...imovel(rx(doc, /Tipo do Risco:\s*(?:\d+\s*-\s*)?(.+)/)), construcao: "", valor_risco: "",
      endereco: up([rx(doc, /Cidade:\s*(.+?)\s{3}UF:/), rx(doc, /UF:\s*([A-Z]{2})\b/)].filter(Boolean).join("/")),
      vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "", data_cotacao: data(rx(doc, /Data da Cotação:\s*(\d{2}\/\d{2}\/\d{4})/)),
      validade_cotacao: data(rx(doc, /Validade da Cotação\s*(\d{2}\/\d{2}\/\d{4})/)), tipo: tipoSeguro(rx(doc, /Tipo do Seguro:\s*(.+?)(?:\s{3}|$)/m)),
    };
    const i0 = achar(doc, /^Coberturas\s+Lim\. Max\. Ind/) + 1, i1 = achar(doc, /^Prêmio Líquido Item|^Custo Perfil/, i0);
    const rows = tabelaCoberturas(doc, i0, i1, { nomeMax: 240, lmi: [240, 300] });
    const o = opcaoDeLinhas(rows, { valor: (r) => R(celEm(r, 240, 300)),
      franquia: (r) => { const fr = celEm(r, 370, 410), pos = celEm(r, 415, 460); return DINHEIRO.test(fr) && /%/.test(pos) ? `${parseFloat(pos.replace(",", "."))}%, mín. R$ ${fr}` : DINHEIRO.test(fr) ? `R$ ${fr}` : ""; } });
    o.assistencia = up(rx(doc, /Custo Perfil de Assistência\s*-\s*(.+?)(?:\s{3}|$)/m));
    // Serviços: bloco "Assistência <plano>:" (o PDF lista todos os planos; vale o contratado)
    const plano = sem(o.assistencia).replace(/^ASSISTENCIA\s+(PERFIL\s+)?/i, "").trim();
    const a0 = plano ? doc.linhas.findIndex((l) => new RegExp(`^Assist[eê]ncia ${plano}:`, "i").test(sem(l.texto))) : -1;
    const a1 = a0 < 0 ? -1 : doc.linhas.findIndex((l, i) => i > a0 && /^(Assist[eê]ncia .+:|SAC|Ouvidoria|Central)/i.test(l.texto));
    Object.assign(o, servicosResidencial(textoEntre(doc, a0, a1, 12)));
    o.premio_total = R(rx(doc, /Prêmio Total:\s*([\d.,]+)/));
    const formas = new Map(), add = (f, it) => { if (!formas.has(f)) formas.set(f, []); formas.get(f).push(it); };
    const p0 = achar(doc, /^Prêmios \/ Condições de Pagamento/), p1 = achar(doc, /^Cláusulas e Observações/, p0);
    for (const l of doc.linhas.slice(p0 + 1, p1 < 0 ? undefined : p1)) {
      const t = l.texto, prim = celX(l, 380, 440), dem = celX(l, 460, 520), juros = /com juros/i.test(t);
      if (!DINHEIRO.test(prim)) continue;
      let m;
      if ((m = t.match(/CART[AÃ]O CR[EÉ]DITO - (\d+) parc/i))) add("Cartão de crédito", { n: +m[1], parcela: +m[1] > 1 ? dem : prim, entrada: +m[1] > 1 && prim !== dem ? prim : "", juros });
      else if ((m = t.match(/^(\d+) Deb CC/i))) add("Débito em conta", { n: +m[1], parcela: +m[1] > 1 ? dem : prim, entrada: +m[1] > 1 && prim !== dem ? prim : "", juros });
      else if (/^1 Boleto \(à vista\)/i.test(t)) add("Boleto", { n: 1, parcela: prim, juros });
      else if ((m = t.match(/^(\d+) Boletos? - s\/ entrada/i))) add("Boleto", { n: +m[1], parcela: +m[1] > 1 ? dem : prim, entrada: +m[1] > 1 && prim !== dem ? prim : "", juros });
      else if ((m = t.match(/^1 Boleto \+ (\d+) Boletos?/i))) add("Boleto", { n: +m[1] + 1, parcela: dem, entrada: prim !== dem ? prim : "", juros });
      else if ((m = t.match(/^1 Boleto \+ (\d+) d[eé]bitos?/i))) add("Boleto + débito em conta", { n: +m[1] + 1, parcela: dem, entrada: prim !== dem ? prim : "", juros });
    }
    o.pagamentos = [...formas].flatMap(([f, its]) => resumirPagamentos(f, its, o.premio_total));
    return resultado(comum, "Mapfre", rx(doc, /Nr\. Cotação:\s*(\d+)/), [o]);
  },
};

// ---------- Allianz (até 4 pacotes na mesma cotação: cada um vira uma opção) ----------
export const allianzResidencial = {
  id: "allianz-residencial", nome: "Allianz Residência",
  detecta: (doc) => /ALLIANZ/.test(doc.texto) && /DETALHES DAS OFERTAS/.test(doc.texto) && /RESID[EÊ]NCIA/.test(doc.texto),
  ler(doc) {
    const vig = datas(rx(doc, /Vigência:\s*(das .+)/));
    const comum = {
      segurado: up(rx(doc, /Olá,\s*(.+?),/)), endereco: up(rx(doc, /Endereço do local segurado:\s*(.+)/)), ...imovel(rx(doc, /Tipo de residência:\s*(.+)/)),
      construcao: "", valor_risco: "", vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "",
      data_cotacao: data(rx(doc, /Cotação criada em:\s*(\d{2}\/\d{2}\/\d{4})/)), validade_cotacao: data(rx(doc, /Garantimos esta cotação at[eé]\S*\s*(\d{2}\/\d{2}\/\d{4})/)),
      tipo: tipoSeguro(rx(doc, /Tipo de Seguro:\s*(.+?)(?:\s{3}|$)/m)),
    };
    // Franquias: tabela "Participação obrigatória", por cobertura
    const franq = {}, f0 = achar(doc, /^PARTICIPAÇÃO OBRIGATÓRIA/), f1 = achar(doc, /^Página \d+ de|^ASSISTÊNCIA 24H/, f0);
    for (const l of doc.linhas.slice(f0 + 1, f1 < 0 ? undefined : f1)) {
      const k = chaveResidencial(l.celulas.filter((c) => c.x < 300).map((c) => c.s).join(" ")), fr = l.celulas.filter((c) => c.x >= 300).map((c) => c.s).join(" ");
      if (k && fr && !franq[k]) franq[k] = franquiaRes(fr);
    }
    // Serviços: a lista é cumulativa (cada plano tem os do anterior); vai do começo até o fim do bloco do plano
    const s0 = achar(doc, /^ASSISTÊNCIA 24H$/), sFim = achar(doc, /^SEU CORRETOR/, s0);
    const titulos = s0 < 0 ? [] : doc.linhas.map((l, i) => ({ i, t: l.texto })).filter(({ i, t, }) => i > s0 && (sFim < 0 || i < sFim) && doc.linhas[i].celulas.length === 1 && doc.linhas[i].celulas[0].x > 240 && /^[A-ZÁ-Ú][a-zá-ú]+$/.test(t.trim()));
    const servicosDoPlano = (plano) => {
      const k = titulos.findIndex((x) => sem(x.t).toUpperCase().trim() === sem(plano).toUpperCase().trim());
      if (k < 0) return {};
      return servicosResidencial(textoEntre(doc, s0, k + 1 < titulos.length ? titulos[k + 1].i : sFim));
    };
    // Blocos de duas colunas (pacotes) com LMI e prêmio
    const COL = [[280, 340, 300, 360], [425, 480, 455, 500]];
    const opcoes = [];
    doc.linhas.forEach((l, i) => {
      if (!/^LMI\s+Prêmio\s+LMI\s+Prêmio/.test(l.texto)) return;
      const nomes = doc.linhas[i - 1].celulas.map((c) => c.s.trim());
      const fim = achar(doc, /^Prêmio Total/, i);
      nomes.forEach((nome, j) => {
        const [a, b, pa, pb] = COL[j] || COL[1];
        const rows = [];
        let total = "";
        for (const ln of doc.linhas.slice(i + 1, fim + 1)) {
          if (/^(--- Página|Página \d+ de)/.test(ln.texto)) continue;
          const nm = ln.celulas.filter((c) => c.x < 270).map((c) => c.s).join(" ");
          if (/^Prêmio Total/.test(ln.texto)) { total = celX(ln, pa, pb); continue; }
          if (/^(TOTAL DO ITEM|Tx\.|Valor Juros|Custo da Apólice|IOF)/.test(ln.texto)) continue;
          rows.push({ nome: limpo(nm), cels: ln.celulas.filter((c) => c.x >= a && c.x <= b) });
        }
        const o = opcaoDeLinhas(rows.filter((r) => r.cels.length), { valor: (r) => (DINHEIRO.test(r.cels[0].s) ? R(r.cels[0].s) : ""), franquia: (r, k) => franq[k] || "" }, nome);
        const as = rows.find((r) => chaveResidencial(r.nome) === "assistencia" && r.cels.length);
        if (as) { o.assistencia = up(`${as.nome} ${as.cels[0].s}`); Object.assign(o, servicosDoPlano(as.cels[0].s)); }
        o.premio_total = R(total);
        opcoes.push(o);
      });
    });
    // Pagamento: débito em conta, uma coluna por pacote ("01x de R$ ...", total ao lado)
    const iDem = achar(doc, /^DEMAIS OPÇÕES DE PARCELAMENTO/), cab = iDem < 0 ? null : doc.linhas[iDem + 1];
    for (const o of opcoes) {
      const h = cab?.celulas.find((c) => sem(c.s).toUpperCase().trim() === sem(o.nome).toUpperCase().trim());
      const itens = [];
      if (h) for (const ln of doc.linhas.slice(iDem + 2)) {
        if (/^PARTICIPAÇÃO/.test(ln.texto)) break;
        const c = ln.celulas.find((x) => x.x >= h.x - 70 && x.x <= h.x + 5 && /^\d+x de/.test(x.s));
        const m = c?.s.match(/^(\d+)x de\s*R\$\s*([\d.,]+)/);
        if (m) itens.push({ n: +m[1], parcela: m[2], total: ln.celulas[ln.celulas.indexOf(c) + 1]?.s });
      }
      o.pagamentos = resumirPagamentos("Débito em conta", itens, o.premio_total);
    }
    return resultado(comum, "Allianz", rx(doc, /Nº Cotação:\s*(\d+)/), opcoes.length ? opcoes : [opcaoResidencial()]);
  },
};

// ---------- Porto Seguro ----------
export const portoResidencial = {
  id: "porto-residencial", nome: "Porto Seguro Residencial",
  detecta: (doc) => /PORTO SEGURO CIA DE SEGUROS GERAIS/.test(doc.texto) && /RESIDENCIAL/.test(doc.texto) && /^COBERTURA\s+L\.M\.I\./m.test(doc.texto),
  ler(doc) {
    const cab = doc.linhas.find((l) => /PORTO SEGURO CIA DE SEGUROS GERAIS/.test(l.texto));
    const prop = prox(doc, /^NOME\s+TIPO DE PESSOA/), cep = prox(doc, /^CEP\s+CIDADE/), nro = prox(doc, /^NÚMERO\s+COMPLEMENTO/);
    const comum = {
      segurado: up(cel(prop, 0)), ...imovel(`${cel(prox(doc, /^TIPO DE RESIDENCIA/), 0)} ${rx(doc, /MODALIDADE:\s*(.+)/)}`), construcao: "", valor_risco: "",
      endereco: up([[celX(cep, 290, 600), celX(nro, 0, 150)].filter(Boolean).join(", "), celX(nro, 380, 600), [celX(cep, 120, 240), celX(cep, 240, 300)].filter(Boolean).join("/")].filter(Boolean).join(" - ")),
      vigencia_inicio: data(prox(doc, /VIGÊNCIA DAS/)?.texto || ""), vigencia_fim: data(prox(doc, /ATE AS 23:59 DO DIA/)?.texto || ""),
      data_cotacao: datas(cab?.texto || "")[0] || "", validade_cotacao: "",
      validade_dias: parseInt(rx(doc, /VALIDADE DE (\d+)/i), 10) || null, tipo: tipoSeguro(prox(doc, /TIPO DE SEGURO:/)?.texto || ""),
    };
    const i0 = achar(doc, /^COBERTURA\s+L\.M\.I\./) + 1, i1 = achar(doc, /PÁGINA \d+ de|^CLÁUSULA DE SERVIÇOS/, i0);
    const rows = tabelaCoberturas(doc, i0, i1, { nomeMax: 240, lmi: [240, 300] });
    const o = opcaoDeLinhas(rows, { valor: (r) => R(celEm(r, 240, 300)),
      franquia: (r) => franquiaRes([...r.antes, ...r.cels.filter((x) => x.x >= 370).map((x) => x.s), ...r.depois].join(" ")) });
    const s0 = achar(doc, /^CLÁUSULA DE SERVIÇOS/), s1 = achar(doc, /^CLÁUSULAS PARTICULARES/, s0);
    if (s0 >= 0) { o.assistencia = up(cel(doc.linhas[s0 + 1], 0).replace(/\s*-\s*REDE.*$/i, "")); Object.assign(o, servicosResidencial(textoEntre(doc, s0 + 1, s1))); }
    // Cláusulas particulares: despesas de salvamento com limite e custos de defesa não contratados
    const iSal = achar(doc, /^DESPESAS DE SALVAMENTO/, s1);
    const sal = iSal < 0 ? "" : (textoEntre(doc, iSal, iSal + 4).match(/LIMITADO A R\$\s*([\d.]+,\d{2})/) || [])[1];
    if (sal && !o.salvamento) { o.salvamento = R(sal); o.f_salvamento = ""; }
    if (/CUSTOS DE DEFESA N[ÃA]O CONTRATADO/.test(doc.texto) && !o.custo_defesa) o.custo_defesa = "NÃO CONTRATADO";
    o.premio_total = R((prox(doc, /^PRÊMIO LÍQUIDO COBERTURAS.*I\.O\.F\./)?.texto.match(DIN_G) || []).pop());
    const NOMES = [[/ADC|DEBITO/, "Débito em conta"], [/BOLETO/, "Boleto"], [/CARTAO PORTO/, "Cartão Porto Seguro"], [/CARTAO/, "Cartão de crédito"]];
    const formas = new Map();
    for (const l of doc.linhas) {
      const m = l.texto.match(/^(\d+) x (.+?)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)\s+R\$\s*([\d.,]+)/);
      if (!m) continue;
      const forma = NOMES.find(([re]) => re.test(sem(m[2]).toUpperCase()))?.[1] || up(m[2]), n = +m[1];
      const it = { n, parcela: n > 1 ? m[4] : m[3], entrada: n > 1 && m[3] !== m[4] ? m[3] : "", juros: num(m[5]) > 0 };
      if (!formas.has(forma)) formas.set(forma, []); formas.get(forma).push(it);
    }
    o.pagamentos = [...formas].flatMap(([f, its]) => resumirPagamentos(f, its, o.premio_total));
    return resultado(comum, "Porto Seguro", cel(cab, cab?.celulas?.length - 1), [o]);
  },
};

// ---------- Yelum ----------
export const yelumResidencial = {
  id: "yelum-residencial", nome: "Yelum Residência",
  detecta: (doc) => /YELUM RESID[EÊ]NCIA/i.test(doc.texto) && /Coberturas Contratadas/.test(doc.texto),
  ler(doc) {
    const num0 = prox(doc, /^Cotação Nº\s+Vigência/), seg = prox(doc, /^Nome do Segurado/), end = prox(doc, /^Endereço\s+Bairro/), res = prox(doc, /^Tipo de Residência\s+Utilização/);
    const vig = datas(cel(num0, 1));
    const comum = {
      segurado: up(cel(seg, 0)), ...imovel(`${cel(res, 0)} ${cel(res, 1)}`), construcao: up(cel(res, 2)), valor_risco: "",
      endereco: up([cel(end, 0).replace(/^RUA RUA /i, "RUA "), [celX(end, 200, 400), celX(end, 400, 450)].filter(Boolean).join("/")].filter(Boolean).join(" - ")),
      vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "", data_cotacao: data(rx(doc, /Criado por:.*?(\d{2}\/\d{2}\/\d{4})/)), validade_cotacao: "",
      tipo: rx(doc, /^Renova Apólice N°[^\n]*\n\s*-\s/m) ? "NOVO" : "",
    };
    // Coberturas: nome e franquia podem continuar nas linhas de baixo; prêmio e começo da franquia vêm na mesma célula
    const i0 = achar(doc, /^Coberturas Contratadas/) + 1, i1 = achar(doc, /^Renova Apólice/, i0);
    const rows = [];
    for (const l of doc.linhas.slice(i0, i1 < 0 ? undefined : i1)) {
      const lmi = l.celulas.find((c) => c.x >= 230 && c.x < 300 && DINHEIRO.test(c.s));
      const nome = l.celulas.filter((c) => c.x < 230).map((c) => c.s).join(" "), dir = l.celulas.filter((c) => c.x >= 330);
      const fr = dir.map((c) => c.s.replace(/^R\$\s*[\d.]+,\d{2}\s*/, "")).join(" ");
      if (lmi) rows.push({ nome, cels: [lmi], fr });
      else if (rows.length) { const r = rows[rows.length - 1]; r.nome = limpo(r.nome + " " + nome); r.fr = limpo(r.fr + " " + fr); }
    }
    const o = opcaoDeLinhas(rows, { valor: (r) => (num(r.cels[0].s) > 0 ? R(r.cels[0].s) : ""), franquia: (r) => franquiaRes(r.fr) });
    o.assistencia = up(rx(doc, /^(Assist[eê]ncia [^\n]+?)\s*-\s*0800/m)) || o.assistencia;
    Object.assign(o, servicosResidencial(textoEntre(doc, achar(doc, /^Principais Serviços/), achar(doc, /^\*Para consulta|^OBSERVAÇÕES/))));
    const dem = prox(doc, /^Prêmio Líquido \(R\$\)/);
    o.premio_total = R(celX(dem, 420, 490));
    // Pagamento: colunas Carnê, Débito, Cartão e Pix; "AVISTA" = 1x, "1+N" = N+1 parcelas iguais
    const iF = achar(doc, /^FORMA DE PAGAMENTO/), hs = iF < 0 ? [] : doc.linhas[iF + 1].celulas;
    const NOME = (s) => (/CARN/i.test(s) ? "Carnê" : /D[EÉ]BITO/i.test(s) ? "Débito em conta" : /CART/i.test(s) ? "Cartão de crédito" : /PIX/i.test(s) ? "Pix" : up(s));
    const formas = new Map(hs.map((h) => [NOME(h.s), []]));
    for (const l of doc.linhas.slice(iF + 2, iF + 40)) {
      const m = cel(l, 0).match(/^(AVISTA|1\+(\d+))$/i);
      if (!m) continue;
      const n = m[2] ? +m[2] + 1 : 1;
      for (const c of l.celulas.slice(1)) {
        const h = hs.reduce((a, b) => (Math.abs(b.x - c.x) < Math.abs(a.x - c.x) ? b : a), hs[0]);
        formas.get(NOME(h.s))?.push({ n, parcela: c.s });
      }
    }
    o.pagamentos = [...formas].flatMap(([f, its]) => resumirPagamentos(f, its, o.premio_total));
    return resultado(comum, "Yelum", cel(num0, 0), [o]);
  },
};

// ---------- Bradesco ----------
export const bradescoResidencial = {
  id: "bradesco-residencial", nome: "Bradesco Residencial",
  detecta: (doc) => /Bradesco Auto\/Re/i.test(doc.texto) && /RESIDENCIAL/.test(doc.texto) && /LIMITES MÁXIMOS DE GARANTIA POR COBERTURA/i.test(doc.texto),
  ler(doc) {
    const nome = prox(doc, /^Nome:\s+CPF:/), rua = prox(doc, /^Cep:\s+Rua:/), bai = prox(doc, /^Bairro:\s+Cidade:/), bai2 = prox(doc, /^Bairro:\s+Cidade:/, 2);
    const iVr = achar(doc, /^Valor em risco declarado/), vr = iVr < 0 ? null : doc.linhas.slice(iVr, iVr + 4).find((l) => DINHEIRO.test(l.texto));
    const vig = [...datas(rx(doc, /Vigência do Seguro:\s*(.+)/)), ...datas(doc.linhas[achar(doc, /Vigência do Seguro:/) + 1]?.texto || "")];
    const tipoImovel = [cel(bai, 3), bai2 && bai2.celulas.every((c) => c.x > 400) ? bai2.texto : ""].join(" ");
    const comum = {
      segurado: up(cel(nome, 0)), ...imovel(tipoImovel), construcao: /Alvenaria:\s*Sim/i.test(doc.texto) ? "ALVENARIA" : "", valor_risco: R(vr?.texto),
      endereco: up([[cel(rua, 1), cel(rua, 2)].filter(Boolean).join(", "), cel(bai, 0), [cel(bai, 1), cel(bai, 2)].filter(Boolean).join("/")].filter(Boolean).join(" - ")),
      vigencia_inicio: vig[0] || "", vigencia_fim: vig[1] || "", data_cotacao: data(rx(doc, /Data\/Hora:\s*(\d{2}\/\d{2}\/\d{4})/)),
      validade_cotacao: "", validade_dias: parseInt(rx(doc, /Validade Cotação:\s*(\d+)\s*dias/), 10) || null, tipo: "",
    };
    const i0 = achar(doc, /^Coberturas\s+LMGCC/) + 1, i1 = achar(doc, /^Somatório dos LMGCC/, i0);
    const rows = tabelaCoberturas(doc, i0, i1, { nomeMax: 240, lmi: [240, 300] });
    const notaA = rx(doc, /\(a\)\s*Básica:\s*([^\n]+(?:\n[^\n(]+)?)/);
    const pi = (r) => { const m = r.sufixo.match(/P\.?\s*I\.?\s*:?\s*(.+)/i); return m ? ` (${up(m[1])})` : ""; };
    const o = opcaoDeLinhas(rows, {
      valor: (r) => R(celEm(r, 240, 300)) + pi(r),
      franquia: (r) => {
        const pos = celEm(r, 320, 400), fr = celEm(r, 400, 480);
        if (/\(a\)/.test(pos + fr)) return /Inc[eê]ndio[^=]*=\s*N[ãa]o h[áa]/i.test(notaA) ? "Sem franquia" : franquiaRes(notaA);
        if (/n[aã]o h[aá]/i.test(pos) && /n[aã]o h[aá]/i.test(fr)) return "Sem franquia";
        if (/%/.test(pos) && DINHEIRO.test(fr)) return `${parseFloat(pos)}%, mín. R$ ${fr.match(DINHEIRO)[0]}`;
        if (DINHEIRO.test(fr)) return `R$ ${fr.match(DINHEIRO)[0]}`;
        return franquiaRes(pos + " " + fr);
      },
    });
    o.assistencia = up(rx(doc, /^(Plano .+?)\s*\(Local de Risco/m));
    Object.assign(o, servicosResidencial(textoEntre(doc, achar(doc, /Principais Serviços de Assist/), achar(doc, /^DEMONSTRATIVO DO PRÊMIO/))));
    o.premio_total = R(rx(doc, /Prêmio total\s+(R\$\s*[\d.,]+)/));
    // Pagamento: seções (Carnê, débito Bradesco, cartão Bradesco); vale a coluna da esquerda ("com entrada")
    const SECOES = [[/^CCB e\/ou Carnê/, "Carnê"], [/^CCB \+ Débito em Conta\/Pix Bradesco/, "Débito em conta Bradesco"], [/^Cartão de Crédito$/, "Cartão de crédito Bradesco"]];
    const formas = new Map(); let atual = null;
    for (const l of doc.linhas) {
      const s = SECOES.find(([re]) => re.test(l.texto.trim()));
      if (s) { atual = s[1]; formas.set(atual, []); continue; }
      if (/^CCB \+ Débito em Conta\/Pix Outros|^(CLÁUSULAS|OBSERVA)/.test(l.texto.trim())) { atual = null; continue; }
      if (!atual) continue;
      const esq = l.celulas.filter((c) => c.x < 300).map((c) => c.s).join(" ");
      const m = esq.match(/^(\d+)x\s+R\$\s*([\d.,]+)\s+(?:--|R\$\s*([\d.,]+))\s+R\$\s*([\d.,]+)/);
      if (m) formas.get(atual).push({ n: +m[1], parcela: m[3] || m[2], entrada: m[3] && m[3] !== m[2] ? m[2] : "", total: m[4] });
    }
    o.pagamentos = [...formas].flatMap(([f, its]) => resumirPagamentos(f, its, o.premio_total));
    return resultado(comum, "Bradesco", rx(doc, /Nº Cotação:\s*(\d+)/), [o]);
  },
};

export const LEITORES_RESIDENCIAL = [hdiResidencial, zurichResidencial, mapfreResidencial, allianzResidencial, portoResidencial, yelumResidencial, bradescoResidencial];

function faltantes(d) {
  const ops = d.seguradoras?.[0]?.opcoes || [], f = [];
  if (!ops.length || ops.some((o) => !o.premio_total)) f.push("premio_total");
  if (!ops.length || ops.some((o) => !o.incendio)) f.push("incendio");
  if (!ops.length || ops.some((o) => !o.pagamentos?.length)) f.push("pagamentos");
  if (!d.vigencia_inicio || !d.vigencia_fim) f.push("vigencia");
  if (!d.segurado) f.push("segurado");
  return f;
}
const ROTULOS = { premio_total: "preço total", incendio: "cobertura de incêndio", pagamentos: "formas de pagamento", vigencia: "vigência", segurado: "segurado" };

/** Como lerPorRegras do Auto, para PDFs de seguro residencial. */
export function lerResidencialPorRegras(doc) {
  const leitor = LEITORES_RESIDENCIAL.find((l) => { try { return l.detecta(doc); } catch { return false; } });
  if (!leitor) return null;
  let dados;
  try { dados = leitor.ler(doc); } catch (e) { console.error(e); return { leitor, dados: null, parcial: true, faltam: ["erro no leitor"], recuperados: [], cobertura: { ok: 0, total: 1 } }; }
  const faltam = faltantes(dados), ops = dados.seguradoras[0].opcoes;
  const ok = CHAVES_RESIDENCIAL.filter((k) => ops[0][k]).length;
  const outras = [...new Set(ops.flatMap((o) => (o.outras_coberturas ? o.outras_coberturas.split("; ") : [])))];
  dados.alertas = [
    `Lido automaticamente pelo leitor ${leitor.nome}.`,
    ...(ops.length > 1 ? [`${ops.length} opções no mesmo PDF (${ops.map((o) => o.nome).join(", ")}): escolha na conferência qual vai para o documento.`] : []),
    ...(faltam.length ? [`Não encontrado no PDF: ${faltam.map((k) => ROTULOS[k] || k).join(", ")}.`] : []),
    ...(outras.length ? [`Coberturas do PDF fora da comparação: ${outras.join("; ")}.`] : []),
  ];
  return { leitor, dados, parcial: faltam.length > 0, faltam, recuperados: [], cobertura: { ok, total: CHAVES_RESIDENCIAL.length } };
}
