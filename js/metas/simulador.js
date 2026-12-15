// Tela "Simulador de ganhos": o consultor informa vendas de um mês ou de um trimestre e vê quanto recebe pelas regras
// do manual. Abre preenchido com o histórico dele (últimos 12 meses da planilha). Moto não tem renda extra.
import { el, repor } from "../util.js?v=1.13.10";
import { NOME_PRODUTO, PRODUTOS_SIMULADOR, repasse, faixa, ajuste, rotuloAjuste, valorBase, proximaFaixa, extraMensalAntiga } from "./regras.js?v=1.13.10";
import { MES_ABREV, mesesDoTrimestre, trimestreDe } from "./calculo.js?v=1.13.10";
import { brl0, brl2 } from "./comum.js?v=1.13.10";
import { carregarMetas } from "./dados.js?v=1.13.10";

export async function telaSimulador(ctx) {
  const { trocar, pagina, eu } = ctx;
  trocar(pagina(el("p", { class: "mut" }, "Carregando o simulador…")));
  let base = null;
  try { base = await carregarMetas(ctx.api, eu, ctx.cfg); } catch { /* o simulador funciona sem os dados da planilha */ }
  const modelo = base?.modelo, R = modelo?.regras || (await import("./regras.js?v=1.13.10")).REGRAS_PADRAO;
  const gestor = eu.papel === "gestor";
  let quem = base?.minha || (gestor ? modelo?.colaboradores[0] : null);
  const H = modelo?.hojeIdx ?? (new Date().getFullYear() * 12 + new Date().getMonth());

  const S = { modo: "tri", ating: 100, sim: {} };
  const PADRAO_PCT = { auto: 20, moto: 25, resid: 30, empres: 30, vida: 30, saude: 10, financ: 5 };
  const hist = () => (quem && modelo ? modelo.historico(quem) : {});
  const zerar = () => { for (const p of PRODUTOS_SIMULADOR) S.sim[p] = { nova: { qtd: 0, premio: 0, pct: PADRAO_PCT[p] }, renov: { qtd: 0, premio: 0, pct: PADRAO_PCT[p] } }; };
  const qtdHist = (h) => (S.modo === "mes" ? Math.round(h.qtdMes) : Math.round(h.qtdTrimestre));
  function preencherHistorico() {
    zerar();
    const h = hist();
    for (const p of PRODUTOS_SIMULADOR) for (const t of ["nova", "renov"]) {
      const x = h[p]?.[t]; if (!x) continue;
      S.sim[p][t] = { qtd: qtdHist(x), premio: Math.round(x.premioMedio), pct: Math.round(x.pctCorretora * 10) / 10 || PADRAO_PCT[p] };
    }
  }
  preencherHistorico();

  const raiz = el("div", { class: "mt" });
  trocar(pagina(raiz));
  let refs = {};
  const montar = () => { refs = {}; repor(raiz, ...tela()); calcular(); };
  montar();

  function tela() {
    const mes = S.modo === "mes";
    return [
      el("div", { class: "topo" },
        el("div", {}, el("h1", {}, "Simulador de ganhos"),
          el("p", { class: "mt-sub" }, mes ? "Simule um mês: informe as vendas novas e as renovações de cada produto no mês e veja a comissão, pelas regras do Manual de Comissionamento."
            : "Simule um trimestre: informe as vendas novas e as renovações de cada produto e veja quanto você recebe, pelas regras do Manual de Comissionamento.")),
        el("div", { class: "linha" },
          gestor && modelo?.colaboradores.length ? el("label", { class: "mut", style: "display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600" }, "Histórico de",
            el("select", { style: "width:auto", onchange: (e) => { quem = modelo.porNome.get(e.target.value); preencherHistorico(); montar(); } },
              ...modelo.colaboradores.map((c) => el("option", { value: c.nome_planilha, selected: c === quem }, c.nome)))) : null,
          el("div", { class: "mt-seg", role: "group", "aria-label": "Horizonte da simulação" },
            ...[["mes", "Mês"], ["tri", "Trimestre"]].map(([m, t]) => el("button", { type: "button", "aria-pressed": String(S.modo === m), onclick: () => trocarModo(m) }, t))))),
      blocoRegua(),
      el("div", { class: "linha" },
        el("button", { type: "button", class: "mt-botao-sec", disabled: !Object.keys(hist()).length, onclick: () => { preencherHistorico(); montar(); } }, "Preencher com meu histórico"),
        el("span", { class: "mut", style: "font-size:13px" }, Object.keys(hist()).length ? "Usa a sua média de vendas, prêmio e comissão da corretora dos últimos 12 meses. Depois, ajuste os números à vontade." : "Ainda não há histórico de vendas na planilha para preencher.")),
      el("div", { class: "mt-sim" },
        el("section", { class: "mt-bloco", "aria-label": "Vendas por produto" }, ...PRODUTOS_SIMULADOR.map(produto)),
        el("aside", { class: "mt-resultado", "aria-live": "polite", "aria-labelledby": "mtRes" },
          el("h2", { id: "mtRes" }, mes ? "Resultado do mês" : "Resultado do trimestre"),
          refs.total = el("div", { class: "grande" }), refs.sub = el("p", { class: "sub" }), refs.comp = el("div", { class: "mt-comp" }),
          refs.dicas = el("ul", { class: "mt-dicas" }), refs.comparar = el("div", { class: "mt-comparar" }),
          mes ? null : el("div", { style: "margin-top:16px" }, el("h3", {}, "Quando cai na conta"),
            el("p", { class: "sub", style: "font-size:13px;margin:2px 0 10px" }, "Comissões: pagas mês a mês. Renda extra: paga no fim do trimestre."),
            refs.fluxo = el("div", { class: "mt-fluxo" })))),
    ];
  }

  function trocarModo(m) {
    if (m === S.modo) return;
    const f = m === "mes" ? 1 / 3 : 3;
    for (const p of PRODUTOS_SIMULADOR) for (const t of ["nova", "renov"]) S.sim[p][t].qtd = Math.round(S.sim[p][t].qtd * f);
    S.modo = m; montar();
  }

  function blocoRegua() {
    const mes = S.modo === "mes";
    const range = el("input", { type: "range", min: "0", max: "150", step: "1", value: String(S.ating), "aria-label": mes ? "Atingimento da meta do mês, em porcentagem" : "Atingimento da meta geral de prêmio do trimestre, em porcentagem" });
    const ponto = el("div", { class: "ponto" });
    const regua = el("div", { class: "mt-regua arrastavel" }, el("div", { class: "faixa baixo" }), el("div", { class: "faixa cima" }),
      el("div", { class: "marca", style: "left:46.667%" }, el("span", {}, `piso ${R.piso}%`)), el("div", { class: "marca", style: "left:66.667%" }, el("span", {}, "100%")), range, ponto);
    const num = el("input", { type: "number", min: "0", max: "150", step: "1", inputmode: "numeric", value: String(S.ating), "aria-label": "Atingimento, em porcentagem (0 a 150)" });
    refs.efeito = el("p", { class: "mt-efeito", "aria-live": "polite" });
    refs.ponto = ponto; refs.num = num; refs.range = range;
    const definir = (v) => { S.ating = Math.max(0, Math.min(150, Math.round(v))); calcular(); };
    range.addEventListener("input", () => definir(+range.value));
    const porX = (ev) => { const b = regua.getBoundingClientRect(); return ((ev.clientX - b.left) / b.width) * 150; };
    regua.addEventListener("pointerdown", (ev) => { ev.preventDefault(); regua.setPointerCapture(ev.pointerId); regua.classList.add("arrastando"); range.focus({ preventScroll: true }); definir(porX(ev)); });
    regua.addEventListener("pointermove", (ev) => { if (regua.hasPointerCapture(ev.pointerId)) definir(porX(ev)); });
    for (const t of ["pointerup", "pointercancel"]) regua.addEventListener(t, () => regua.classList.remove("arrastando"));
    const aplicar = () => { const v = parseFloat(String(num.value).replace(",", ".")); if (!isNaN(v)) definir(v); else calcular(); };
    num.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); aplicar(); } });
    return el("section", { class: "mt-bloco", "aria-labelledby": "mtAting" },
      el("h2", { id: "mtAting" }, "Atingimento da meta"),
      el("p", { class: "mt-sub" }, `Abaixo de ${R.piso}%, o valor cai para a metade; de ${R.piso}% em diante, é multiplicado pelo atingimento.`),
      el("div", { class: "mt-duas-reguas" }, el("div", {},
        el("h3", {}, mes ? "Meta do mês " : "Meta geral do trimestre ", el("small", { class: "mut", style: "font-family:var(--font-body);font-size:12px" }, mes ? "ajusta as comissões" : "ajusta as comissões e a renda extra")),
        regua,
        el("div", { class: "mt-aplica" }, el("label", {}, "Ou digite"), num, el("span", {}, "%"), el("button", { type: "button", class: "mt-botao-sec", onclick: aplicar }, "Aplicar")),
        refs.efeito,
        el("p", { class: "mt-sub", style: "font-size:12px;margin-top:6px" }, mes ? "A renda extra não entra na conta do mês: ela é apurada e paga no fim do trimestre."
          : "Na simulação do trimestre, o mesmo percentual vale para as comissões dos três meses e para a renda extra de todos os produtos (como no Exemplo 6 do manual)."))));
  }

  function produto(p) {
    const d = S.sim[p], nome = NOME_PRODUTO[p], mes = S.modo === "mes", h = hist()[p] || {};
    const regra = R.repasse.fixo[p] != null ? `repasse fixo de ${R.repasse.fixo[p]}%` : "repasse pela faixa da corretora";
    // Como no protótipo: só o primeiro produto começa aberto; os demais mostram o subtotal e abrem com um clique.
    // Os que a pessoa abrir continuam abertos ao trocar Mês/Trimestre ou preencher o histórico.
    const abertos = (S.abertos ||= new Set(["auto"]));
    const campo = (rot, obj, chave, passo, aria) => {
      const i = el("input", { type: "number", min: "0", step: passo, inputmode: "decimal", value: String(obj[chave]), "aria-label": aria });
      i.addEventListener("input", () => { obj[chave] = parseFloat(String(i.value).replace(",", ".")) || 0; calcular(); });
      return el("div", {}, el("label", {}, rot), i);
    };
    const linhas = [["nova", "Vendas novas"], ["renov", "Renovações"]].map(([t, rot]) => {
      const x = h[t];
      refs[`out-${p}-${t}`] = el("div", { class: "saida" });
      return el("div", { class: "mt-lin" }, el("div", { class: "tipo" }, rot),
        campo(p === "saude" && t === "nova" ? "Vidas" : "Quantidade", d[t], "qtd", "1", `${rot} de ${nome}: quantidade`),
        campo("Prêmio médio (R$)", d[t], "premio", "50", `${rot} de ${nome}: prêmio médio`),
        campo("Comissão da corretora (%)", d[t], "pct", "0.5", `${rot} de ${nome}: comissão da corretora`),
        refs[`out-${p}-${t}`],
        x ? el("div", { class: "hist" }, `Seu histórico: ${qtdHist(x)} por ${mes ? "mês" : "trimestre"} · prêmio médio ${brl0(x.premioMedio)} · corretora ${x.pctCorretora.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% · `,
          el("button", { type: "button", onclick: () => { d[t] = { qtd: qtdHist(x), premio: Math.round(x.premioMedio), pct: Math.round(x.pctCorretora * 10) / 10 }; montar(); } }, "usar")) : null);
    });
    const extras = [];
    if (p === "moto") extras.push(el("div", { class: "mt-lin" }, el("div", { class: "hist" }, "Moto não conta para a renda extra (diretriz da corretora e do manual). Conta só para a meta de prêmio, junto com Auto.")));
    if (R.extraInicio[p] && !mes) {
      refs[`out-${p}-extra`] = el("div", { class: "saida" });
      extras.push(el("div", { class: "mt-lin" }, el("div", { class: "tipo" }, "Renda extra"),
        el("div", { class: "hist", style: "grid-column:2/5;margin:0;padding-bottom:6px" }, `Pela tabela de ${nome}, conforme as vendas novas acima, multiplicada pela meta geral do trimestre.`),
        refs[`out-${p}-extra`]));
    }
    refs[`sub-${p}`] = el("span", { class: "sub-v" });
    return el("details", { class: "mt-produto", open: abertos.has(p) ? true : null, ontoggle: (e) => { if (e.target.open) abertos.add(p); else abertos.delete(p); } },
      el("summary", {}, el("span", {}, el("span", { class: "nome" }, nome), " ", el("span", { class: "regra" }, `· ${regra}`)), refs[`sub-${p}`]),
      ...linhas, ...extras);
  }

  function calcular() {
    const mes = S.modo === "mes", a = S.ating, aj = ajuste(R, a);
    refs.ponto.style.left = Math.min(100, (a / 150) * 100) + "%"; refs.num.value = String(a); refs.range.value = String(a);
    repor(refs.efeito, ...(a < R.piso ? ["Com ", el("b", {}, `${a}%`), " você está abaixo do piso: recebe ", el("b", {}, rotuloAjuste(R, a)), ` ${mes ? "das comissões do mês" : "das comissões e da renda extra"}. A partir de ${R.piso}%, você recebe o mesmo percentual que atingir da meta.`]
      : ["Com ", el("b", {}, `${a}%`), " você recebe ", el("b", {}, `${a}%`), ` ${mes ? "das comissões do mês" : "das comissões e da renda extra"}${a > 100 ? ", acima do valor integral" : ""}.`]));
    refs.efeito.className = "mt-efeito " + (a < R.piso ? "baixo" : "cima");
    let nova = 0, renov = 0, extra = 0; const dicas = [];
    for (const p of PRODUTOS_SIMULADOR) {
      const d = S.sim[p]; let sub = 0;
      for (const t of ["nova", "renov"]) {
        const x = d[t], rep = repasse(R, p, t, x.pct), c = x.qtd * x.premio * (x.pct / 100) * (rep / 100);
        if (t === "nova") nova += c; else renov += c;
        sub += c * aj;
        const fx = R.repasse.fixo[p] != null ? "repasse fixo" : `faixa ${R.nomesFaixa[Math.max(0, faixa(R, x.pct))]}`;
        repor(refs[`out-${p}-${t}`], el("b", {}, brl2(c)), el("small", {}, `${fx} · repasse ${rep.toLocaleString("pt-BR")}%`));
      }
      if (R.extraInicio[p] && !mes) {
        const n = d.nova.qtd, vb = valorBase(R, p, n), rec = vb * aj; extra += rec; sub += rec;
        repor(refs[`out-${p}-extra`], el("b", {}, brl2(rec)), el("small", {}, n < R.minimo[p] ? `mínimo de ${R.minimo[p]} vendas novas` : `valor-base ${brl0(vb)} × ${rotuloAjuste(R, a)}`));
        const prox = proximaFaixa(R, p, n);
        if (n > 0 && n < R.minimo[p]) dicas.push(`${NOME_PRODUTO[p]}: faltam ${R.minimo[p] - n} vendas novas para começar a ganhar renda extra.`);
        else if (n >= R.minimo[p] && prox) dicas.push(`${NOME_PRODUTO[p]}: mais ${prox.faltam} vendas novas e a renda extra sobe de ${brl0(vb)} para ${brl0(prox.valor)} (antes do ajuste).`);
      }
      refs[`sub-${p}`].textContent = sub ? brl2(sub) : "—";
    }
    const bruto = nova + renov, ajustada = bruto * aj, total = ajustada + extra;
    refs.total.textContent = brl2(total);
    refs.sub.textContent = mes ? `Comissões × ${rotuloAjuste(R, a)} (meta do mês). A renda extra é apurada no trimestre.` : `Comissões e renda extra × ${rotuloAjuste(R, a)} (meta geral do trimestre).`;
    const linha = (rot, val, cls = "") => el("div", { class: "mt-l " + cls }, el("span", {}, rot), el("b", {}, val));
    repor(refs.comp, linha("Comissão de vendas novas", brl2(nova)), linha("Comissão de renovações", brl2(renov)), linha("Total das comissões", brl2(bruto), "subtotal"),
      linha(mes ? `Ajuste pela meta do mês (× ${rotuloAjuste(R, a)})` : `Ajuste pela meta (× ${rotuloAjuste(R, a)})`, brl2(ajustada), "destaque"),
      mes ? linha("Renda extra", "no fim do trimestre", "nota") : linha("Renda extra, paga no fim do trimestre", brl2(extra)),
      linha(mes ? "Total do mês" : "Total do trimestre", brl2(total), "forte"));
    repor(refs.dicas, ...(mes ? [] : dicas.slice(0, 3)).map((t) => el("li", {}, t)));
    // Comparação com a regra anterior: mesmas quantidades, com o histórico (prêmio médio, % da corretora e % que o consultor recebia).
    const h = hist(); let atual = 0, temHist = false;
    for (const p of PRODUTOS_SIMULADOR) {
      for (const t of ["nova", "renov"]) { const x = h[p]?.[t], q = S.sim[p][t].qtd; if (!x || !q || x.pctVendedor == null) continue; temHist = true; atual += q * x.premioMedio * (x.pctCorretora / 100) * (x.pctVendedor / 100); }
      const n = S.sim[p].nova.qtd; if (n) atual += mes ? extraMensalAntiga(R, p, n) : 3 * extraMensalAntiga(R, p, Math.floor(n / 3));
    }
    const comparavel = mes ? ajustada : total, dif = comparavel - atual;
    repor(refs.comparar, ...(temHist ? [mes ? "Na regra anterior, este mês, com o seu histórico e as mesmas quantidades, renderia " : "Na regra anterior, com o seu histórico e as mesmas quantidades: ", el("b", {}, brl2(atual)), ". Diferença para a nova política: ",
      el("b", {}, `${dif >= 0 ? "+" : "−"}${brl2(Math.abs(dif))}`), atual > 0 ? ` (${dif >= 0 ? "+" : "−"}${Math.round((Math.abs(dif) / atual) * 100)}%).` : "."] : ["Sem histórico da regra anterior para comparar."]));
    if (refs.fluxo) {
      // Como no protótipo: 12 meses a partir do início do trimestre; comissões nos três meses dele, renda extra no último.
      const k0 = mesesDoTrimestre(trimestreDe(H))[0], ms = [...Array(12).keys()].map((i) => k0 + i);
      const vals = ms.map((_, i) => (i < 3 ? ajustada / 3 : 0) + (i === 2 ? extra : 0)), max = Math.max(1, ...vals);
      repor(refs.fluxo, el("div", { class: "mt-fluxo-meses" }, ...ms.map((k, i) => el("i", { style: `height:${Math.max(2, (vals[i] / max) * 86)}px`, title: `${MES_ABREV[k % 12]}: ${brl2(vals[i])}` }))),
        el("div", { class: "mt-fluxo-rot" }, ...ms.map((k) => el("span", {}, MES_ABREV[k % 12]))));
    }
  }
}
