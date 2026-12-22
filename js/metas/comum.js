// Peças comuns às telas de metas: formatos, seletor de período, medidor (reloginho), gráfico do ano, visão geral recolhível.
import { el } from "../util.js?v=1.14.1";
import { anoDe, nomeMes, rotTrimestre, trimestreDe, mesesDoTrimestre, MES_ABREV, diasUteis, diasUteisPassados } from "./calculo.js?v=1.14.1";

export const brl0 = (v) => (v < -0.5 ? "−" : "") + "R$ " + Math.round(Math.abs(v || 0)).toLocaleString("pt-BR");
/** Rótulo curto para eixos de gráfico: 253 mil, 1,01 mi (antes, 1.014.000 virava "1.014 mil" e não cabia). */
export const rotuloEixo = (v) => (v >= 999500 ? `${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi` : v >= 1000 ? `${Math.round(v / 1000)} mil` : String(Math.round(v)));
export const brl2 = (v) => (v < -0.005 ? "−" : "") + "R$ " + Math.abs(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (v) => (v == null || !isFinite(v) ? "—" : Math.round(v) + "%");
/** "AUTO" → "Auto"; "VIDA INDIVIDUAL" → "Vida individual". */
export const nomeCategoria = (s) => { const t = String(s || "").toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
/** O ano só aparece nos textos quando não é o ano de hoje. */
export const comAno = (k, hojeIdx) => (anoDe(k) === anoDe(hojeIdx) ? "" : ` de ${anoDe(k)}`);
export const COR_SITUACAO = { abaixo: "#E0483A", atencao: "#F2B634", ok: "#2E9E66" };

/** Meses e rótulo do período escolhido. per: "mes" | "tri" | "ano"; idx: índice de um mês do período. */
export function janela(per, idx) {
  if (per === "mes") return { ks: [idx], rot: `${nomeMes(idx)} de ${anoDe(idx)}` };
  if (per === "tri") { const t = trimestreDe(idx); return { ks: mesesDoTrimestre(t), rot: `${rotTrimestre(t)} de ${anoDe(idx)}` }; }
  const a = anoDe(idx); return { ks: [...Array(12).keys()].map((m) => a * 12 + m), rot: `Ano de ${a}` };
}
export const passoPeriodo = (per) => (per === "mes" ? 1 : per === "tri" ? 3 : 12);

/** Seletor Mês | Trimestre | Ano com setas. estado: { per, idx }; limites: { primeiro, ultimo }. */
export function seletorPeriodo(estado, limites, aoMudar, rotulo = "Período") {
  const { rot } = janela(estado.per, estado.idx);
  const mudarPer = (p) => () => { estado.per = p; aoMudar(); };
  const andar = (d) => () => {
    estado.idx = Math.min(limites.ultimo, Math.max(limites.primeiro, estado.idx + d * passoPeriodo(estado.per)));
    aoMudar();
  };
  const bloco = (k) => (estado.per === "mes" ? k : estado.per === "tri" ? trimestreDe(k) : anoDe(k));
  return el("div", { class: "mt-periodo" },
    el("div", { class: "mt-seg", role: "group", "aria-label": rotulo },
      ...[["mes", "Mês"], ["tri", "Trimestre"], ["ano", "Ano"]].map(([p, t]) =>
        el("button", { type: "button", "aria-pressed": String(estado.per === p), onclick: mudarPer(p) }, t))),
    el("span", { class: "mt-nav" },
      el("button", { type: "button", class: "mt-passo", "aria-label": "Período anterior", disabled: bloco(estado.idx) <= bloco(limites.primeiro), onclick: andar(-1) }, "‹"),
      el("span", { class: "mt-rotulo", "aria-live": "polite" }, rot),
      el("button", { type: "button", class: "mt-passo", "aria-label": "Próximo período", disabled: bloco(estado.idx) >= bloco(limites.ultimo), onclick: andar(1) }, "›")));
}

/** Ritmo esperado para hoje (fração da meta do período), pelos dias úteis. */
export function ritmoIdeal(modelo, c, ks) {
  let total = 0, feito = 0;
  const passados = diasUteisPassados(modelo.hoje);
  for (const k of ks) {
    const m = modelo.mes(c, k).meta; total += m;
    if (k < modelo.hojeIdx) feito += m;
    else if (k === modelo.hojeIdx) feito += (m * passados) / diasUteis(k);
  }
  return total > 0 ? feito / total : 0;
}
/** Dias úteis que restam no período (hoje incluído). */
export function diasUteisRestantes(modelo, ks) {
  let n = 0;
  for (const k of ks) {
    if (k > modelo.hojeIdx) n += diasUteis(k);
    else if (k === modelo.hojeIdx) n += diasUteis(k) - diasUteisPassados(modelo.hoje);
  }
  return Math.max(1, n);
}
/** Situação pelo ritmo: no ritmo, perto ou abaixo. */
export const situacaoRitmo = (ating, ritmo) => (ating >= 1 ? "ok" : ating >= ritmo * 0.95 ? "ok" : ating >= ritmo * 0.75 ? "atencao" : "abaixo");

/**
 * Medidor (reloginho) com faixas vermelho / amarelo / verde. valor em %.
 * faixas: { amarelo, verde, max, textos: [abaixo, meio, acima] }.
 */
export function medidor(valor, faixas, { ritmo = null, oque = "", pendente = false } = {}) {
  const { amarelo, verde, max: MAX, textos } = faixas, R = 42, cx = 54, cy = 52, esp = 13, v = Math.max(0, valor || 0);
  const ang = (x) => Math.PI * (1 - Math.min(MAX, Math.max(0, x)) / MAX);
  const pt = (x, r) => [cx + r * Math.cos(ang(x)), cy - r * Math.sin(ang(x))].map((n) => n.toFixed(2));
  const arco = (a, b, cor) => { const [x1, y1] = pt(a, R), [x2, y2] = pt(b, R); return `<path d="M${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2}" stroke="${cor}" stroke-width="${esp}" fill="none"/>`; };
  const vr = Math.round(v); // a cor segue o número que aparece na tela (99,95% aparece e conta como 100%)
  const faixa = vr < amarelo ? "abaixo" : vr < verde ? "atencao" : "ok";
  const rot = pendente ? "Ainda não começou" : vr < amarelo ? textos[0] : vr < verde ? textos[1] : textos[2];
  const fol = MAX * 0.0067, [nx, ny] = pt(v, R - 3);
  let s = `<svg viewBox="0 0 108 64" role="img" aria-label="${Math.round(v)}% ${oque}: ${rot.toLowerCase()}">`;
  s += `<title>${Math.round(v)}% ${oque}. Vermelho: abaixo de ${amarelo}%. Amarelo: de ${amarelo}% a ${verde}%. Verde: ${verde}% ou mais.</title>`;
  s += arco(0, amarelo - fol, COR_SITUACAO.abaixo) + arco(amarelo + fol, verde - fol, COR_SITUACAO.atencao) + arco(verde + fol, MAX, COR_SITUACAO.ok);
  if (ritmo != null) {
    const [a1, b1] = pt(ritmo, R - esp / 2 - 3), [a2, b2] = pt(ritmo, R + esp / 2 + 3);
    s += `<line x1="${a1}" y1="${b1}" x2="${a2}" y2="${b2}" stroke="currentColor" stroke-width="2"><title>Ritmo esperado para hoje: ${Math.round(ritmo)}%</title></line>`;
  }
  s += `<line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="5.5" fill="currentColor"/></svg>`;
  const caixa = el("div", { class: "mt-medidor", style: "color:var(--ink)" });
  caixa.innerHTML = s;
  caixa.append(el("div", { class: "st", style: "color:var(--fg)" }, el("b", {}, `${Math.round(v)}%`), el("i", { style: `background:${pendente ? "var(--line-2)" : COR_SITUACAO[faixa]}` }), rot));
  return caixa;
}

/** Gráfico do ano (meta × vendido por mês) com o período escolhido em destaque. */
export function graficoAno(modelo, c, ksSelecionados) {
  const a = anoDe(ksSelecionados[0]), ks = [...Array(12).keys()].map((m) => a * 12 + m), H = modelo.hojeIdx;
  const ms = ks.map((k) => modelo.mes(c, k));
  const W = 1100, Al = 260, pl = 60, pr = 24, pt = 20, pb = 30;
  const max = Math.max(1, ...ms.map((m) => Math.max(m.meta, m.realizado))) * 1.12, bw = (W - pl - pr) / 12;
  const y = (v) => pt + (Al - pt - pb) * (1 - v / max);
  let s = `<svg viewBox="0 0 ${W} ${Al}" role="img" aria-label="Meta e vendido por mês em ${a}">`;
  for (let g = 0; g <= 4; g++) {
    const v = (max / 4) * g;
    s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--surface-2)"/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="var(--muted)">${rotuloEixo(v)}</text>`;
  }
  ms.forEach((m, i) => {
    const k = ks[i], x = pl + i * bw, atual = k === H, fut = k > H, sel = ksSelecionados.includes(k), nome = MES_ABREV[k % 12];
    if (sel) s += `<rect x="${x + 2}" y="${pt - 6}" width="${bw - 4}" height="${Al - pt - pb + 6}" rx="6" fill="var(--surface-2)"/>`;
    if (m.meta > 0) s += `<rect x="${x + bw * 0.14}" y="${y(m.meta)}" width="${bw * 0.34}" height="${Al - pb - y(m.meta)}" rx="3" fill="var(--line-2)"><title>${nome}/${a}: meta ${brl0(m.meta)}</title></rect>`;
    if (!fut && m.realizado > 0) {
      s += `<rect x="${x + bw * 0.5}" y="${y(m.realizado)}" width="${bw * 0.34}" height="${Al - pb - y(m.realizado)}" rx="3" fill="${atual ? "var(--sky-soft)" : "var(--sky)"}"><title>${nome}/${a}: vendido ${brl0(m.realizado)}${atual ? " (mês em andamento)" : ""}</title></rect>`;
      if (m.meta > 0) s += `<text x="${x + bw / 2}" y="${Math.min(y(m.meta), y(m.realizado)) - 6}" text-anchor="middle" font-size="11" fill="var(--ink)" font-weight="600">${pct((m.realizado / m.meta) * 100)}</text>`;
    }
    s += `<text x="${x + bw / 2}" y="${Al - 10}" text-anchor="middle" font-size="12" fill="${sel || atual ? "var(--ink)" : "var(--muted)"}" font-weight="${sel || atual ? 700 : 400}">${nome}</text>`;
  });
  const caixa = el("div", { class: "mt-evo" });
  caixa.innerHTML = s + "</svg>";
  return caixa;
}

/** Bloco recolhível "Visão geral <ano>": aberto por padrão; a escolha fica guardada neste navegador. */
const CHAVE_VG = "supera.metas.visaoGeralAberta";
export function visaoGeral(titulo, resumo, ...conteudo) {
  let aberta = true;
  try { aberta = localStorage.getItem(CHAVE_VG) !== "0"; } catch { /* navegador sem armazenamento */ }
  const corpo = el("div", { id: "mtVgCorpo", hidden: !aberta }, ...conteudo);
  const linhaResumo = el("p", { class: "mt-sub", hidden: aberta }, resumo);
  const botao = el("button", { type: "button", "aria-expanded": String(aberta), "aria-controls": "mtVgCorpo",
    onclick: () => {
      aberta = !aberta;
      try { localStorage.setItem(CHAVE_VG, aberta ? "1" : "0"); } catch { /* ignora */ }
      botao.setAttribute("aria-expanded", String(aberta)); corpo.hidden = !aberta; linhaResumo.hidden = aberta;
    } }, el("span", { class: "mt-vg-seta", "aria-hidden": "true" }), el("span", { class: "mt-vg-tit" }, titulo));
  return el("section", { class: "mt-bloco", "aria-label": titulo }, el("h2", { class: "mt-vg-cab" }, botao), linhaResumo, corpo);
}

export const legenda = (itens) => el("div", { class: "mt-legenda" }, ...itens.map(([cor, txt]) => el("span", {}, el("i", { style: `background:${cor}` }), txt)));
export const trimestresDoPeriodo = (ks) => [...new Set(ks.map(trimestreDe))];
export { rotTrimestre, trimestreDe, mesesDoTrimestre };
