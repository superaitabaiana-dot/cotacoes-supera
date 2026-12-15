// Tela "Carteira": tudo o que foi fechado, o que não renovou e o que está a renovar, com filtros, lista, análises
// e exportação (planilha .xlsx e PDF). Dados: Conferência Renovações + vendas fora da lista (ALIMENTAÇÃO).
import { el, repor, baixar } from "../util.js?v=1.13.10";
import { MES_ABREV, rotMes, nomeMes, anoDe } from "./calculo.js?v=1.13.10";
import { faixaRenovacao } from "./regras.js?v=1.13.10";
import { brl0, brl2, pct, nomeCategoria, COR_SITUACAO } from "./comum.js?v=1.13.10";
import { carregarMetas } from "./dados.js?v=1.13.10";
import { relatorioXlsx, relatorioPdf } from "./relatorio.js?v=1.13.10";

const GRUPOS = ["Fechado", "Não renovado", "A renovar"];
const COR_GRUPO = { "Fechado": "#1F8F62", "Não renovado": "#C0392B", "A renovar": "#1E8FE6" };
const SITUACOES = ["Renovada", "Venda nova", "Não renovada", "A renovar", "Vencida, ainda no prazo"];
const AJUDA = {
  "Renovada": "Renovação lançada (inclusive quando o cliente foi lançado em outro mês)",
  "Venda nova": "Seguro novo: venda fora da lista ou cliente da lista lançado como novo (ex.: trocou de seguradora)",
  "Não renovada": "Venceu e passou do prazo de tolerância sem lançamento",
  "A renovar": "Ainda não venceu",
  "Vencida, ainda no prazo": "Venceu, mas ainda pode ser lançada (tolerância da planilha)",
};

let filtroPedido = null; // atalho vindo de "Minhas metas"
export function definirFiltroCarteira(f) { filtroPedido = f; }

export async function telaCarteira(ctx) {
  const { trocar, pagina, eu } = ctx;
  trocar(pagina(el("p", { class: "mut" }, "Carregando a carteira…")));
  let base;
  try { base = await carregarMetas(ctx.api, eu, ctx.cfg); } catch (e) { return trocar(pagina(el("div", { class: "vazio" }, el("h2", {}, "Não foi possível carregar a carteira"), el("p", { class: "mut" }, e.message)))); }
  const { modelo, minha } = base, gestor = eu.papel === "gestor";
  if (base.vazio) return trocar(pagina(el("div", { class: "vazio" }, el("h2", {}, "A carteira ainda não chegou"), el("p", { class: "mut" }, "A planilha \"Renovações e Metas\" ainda não foi enviada ao sistema."))));
  if (!gestor && !minha) return trocar(pagina(el("div", { class: "vazio" }, el("h2", {}, "Seu usuário ainda não está ligado à planilha"), el("p", { class: "mut" }, "Peça ao gestor para ligar o seu usuário ao seu nome na planilha de metas."))));

  const R = modelo.regras, H = modelo.hojeIdx, lim = modelo.limites();
  const colabs = gestor ? modelo.colaboradores : [minha];
  const LINHAS = modelo.carteira(colabs);
  const ini = modelo.mesInicial(), padrao = () => ({ busca: "", de: Math.max(lim.primeiro, ini - 2), ate: Math.min(lim.ultimo, Math.max(ini + 1, Math.max(lim.primeiro, ini - 2) + 2)), grupos: new Set(GRUPOS), status: "", cat: "", seg: "", cons: "" });
  const F = padrao();
  if (filtroPedido) {
    Object.assign(F, filtroPedido, { grupos: new Set(filtroPedido.grupos || GRUPOS) });
    if (!gestor) F.cons = "";
    filtroPedido = null;
  }
  let ordem = { col: "venc", dir: 1 }, limite = 25, vista = "lista", medida = "qtd";

  const unicos = (k) => [...new Set(LINHAS.map((l) => l[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const opcoes = (lista, todos, atual, rot = (x) => x) => [el("option", { value: "" }, todos), ...lista.map((v) => el("option", { value: String(v), selected: String(v) === String(atual) }, rot(v)))];
  const meses = []; for (let k = lim.primeiro; k <= lim.ultimo; k++) meses.push(k);
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  function filtrar(semGrupo = false) {
    const b = norm(F.busca.trim());
    return LINHAS.filter((l) => l.k >= F.de && l.k <= F.ate && (semGrupo || F.grupos.has(l.grupo)) && (!F.status || l.status === F.status)
      && (!F.cat || l.cat === F.cat) && (!F.seg || l.seg === F.seg) && (!F.cons || l.colaboradora === F.cons)
      && (!b || norm(l.cli).includes(b) || norm(l.apolice).includes(b)));
  }
  const CHAVES = { venc: (l) => l.k * 100 + l.dia, cli: (l) => norm(l.cli), prod: (l) => l.cat + l.desc, seg: (l) => l.seg, cons: (l) => l.cons, sit: (l) => l.status, premio: (l) => l.premio };
  const ordenar = (ls) => { const k = CHAVES[ordem.col]; return ls.slice().sort((a, b) => { const x = k(a), y = k(b); return (x < y ? -1 : x > y ? 1 : 0) * ordem.dir || String(a.id).localeCompare(String(b.id)); }); };
  const somaP = (ls) => ls.reduce((s, l) => s + l.premio, 0);
  const taxa = (ls) => { const prev = ls.filter((l) => l.prevista); return prev.length ? (prev.filter((l) => l.status === "Renovada").length / prev.length) * 100 : null; };
  const dataTxt = (l) => `${String(l.dia).padStart(2, "0")}/${String((l.k % 12) + 1).padStart(2, "0")}/${anoDe(l.k)}`;
  const textoFiltros = () => {
    const p = [`${rotMes(F.de)} a ${rotMes(F.ate)}`];
    if (F.grupos.size < 3) p.push([...F.grupos].join(" + "));
    for (const [k, r] of [["status", "situação"], ["cat", "produto"], ["seg", "seguradora"]]) if (F[k]) p.push(`${r}: ${k === "cat" ? nomeCategoria(F[k]) : F[k]}`);
    if (F.cons) p.push(`consultor: ${modelo.porNome.get(F.cons)?.nome || F.cons}`);
    if (F.busca) p.push(`busca: "${F.busca}"`);
    return p.join(" · ");
  };

  const raiz = el("div", { class: "mt" });
  trocar(pagina(raiz));
  const desenhar = () => repor(raiz, ...montar());

  function montar() {
    if (F.de > F.ate) [F.de, F.ate] = [F.ate, F.de];
    const base2 = filtrar(true), ls = filtrar();
    return [
      el("div", { class: "topo" }, el("div", {}, el("h1", {}, "Carteira"),
        el("p", { class: "mt-sub" }, "O que foi fechado, o que não renovou e o que está para renovar. Vem das abas \"Conferência Renovações\" e \"ALIMENTAÇÃO\" da planilha."))),
      filtros(),
      grupos(base2),
      el("div", { class: "mt-barra-lista" },
        el("div", { class: "mt-seg", role: "group", "aria-label": "Visualização" },
          ...[["lista", "Lista"], ["analise", "Análises"]].map(([v, t]) => el("button", { type: "button", "aria-pressed": String(vista === v), onclick: () => { vista = v; desenhar(); } }, t))),
        el("div", { class: "dir" }, el("span", { class: "mut", "aria-live": "polite" }, `${ls.length} ${ls.length === 1 ? "item" : "itens"} no filtro`),
          el("button", { type: "button", class: "mt-icone", title: "Baixar planilha (Excel)", "aria-label": "Baixar planilha (Excel) com os itens filtrados", onclick: () => exportar("xlsx", ls) }, iconePlanilha()),
          el("button", { type: "button", class: "mt-icone", title: "Baixar PDF", "aria-label": "Baixar PDF com os itens filtrados", onclick: () => exportar("pdf", ls) }, iconePdf()))),
      vista === "lista" ? listaEl(ls) : analises(ls),
    ];
  }

  function filtros() {
    const sel = (campo, lista, todos, rot) => el("select", { onchange: (e) => { F[campo] = e.target.value; limite = 25; desenhar(); } }, ...opcoes(lista, todos, F[campo], rot));
    const mesSel = (campo) => el("select", { onchange: (e) => { F[campo] = +e.target.value; limite = 25; desenhar(); } }, ...meses.map((k) => el("option", { value: String(k), selected: k === F[campo] }, rotMes(k))));
    const busca = el("input", { type: "search", placeholder: "Nome do cliente ou apólice", autocomplete: "off", value: F.busca });
    let t = null;
    busca.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { F.busca = busca.value; limite = 25; const pos = busca.selectionStart; desenhar(); const b = raiz.querySelector('input[type="search"]'); b?.focus(); b?.setSelectionRange(pos, pos); }, 250); });
    return el("section", { class: "mt-bloco mt-filtros", role: "search", "aria-label": "Filtros da carteira" },
      el("div", { class: "campos" },
        el("label", { class: "largo" }, "Buscar", busca),
        el("label", {}, "De", mesSel("de")), el("label", {}, "Até", mesSel("ate")),
        el("label", {}, "Situação detalhada", sel("status", SITUACOES, "Todas")),
        el("label", {}, "Produto", sel("cat", unicos("cat"), "Todos", nomeCategoria)),
        el("label", {}, "Seguradora", sel("seg", unicos("seg"), "Todas")),
        gestor ? el("label", {}, "Consultor", sel("cons", modelo.colaboradores.map((c) => c.nome_planilha), "Todos", (n) => modelo.porNome.get(n)?.nome || n)) : null),
      el("div", { class: "mt-filtros-rodape" }, el("span", {}, `Mostrando: ${textoFiltros()}`),
        el("button", { type: "button", class: "mt-link", onclick: () => { Object.assign(F, padrao()); limite = 25; desenhar(); } }, "Limpar filtros")));
  }

  function grupos(ls) {
    const tx = taxa(ls), cor = tx == null ? "var(--line-2)" : COR_SITUACAO[faixaRenovacao(R, tx)];
    return el("div", { class: "mt-grupos", role: "group", "aria-label": "Situação: clique para mostrar ou esconder cada grupo" },
      ...GRUPOS.map((g) => {
        const gs = ls.filter((l) => l.grupo === g);
        return el("button", { type: "button", "aria-pressed": String(F.grupos.has(g)), title: `Mostrar ou esconder: ${g}`,
          onclick: () => { if (F.grupos.has(g)) { if (F.grupos.size > 1) F.grupos.delete(g); } else F.grupos.add(g); limite = 25; desenhar(); } },
          el("i", { style: `background:${COR_GRUPO[g]}` }), el("div", {}, el("b", {}, g), el("span", {}, `${gs.length} · ${brl0(somaP(gs))}`)));
      }),
      el("div", { class: "mt-grupo-taxa", title: "Renovadas ÷ renovações previstas" }, el("i", { style: `background:${cor}` }),
        el("div", {}, el("b", {}, `Taxa de renovação ${pct(tx)}`), el("span", {}, "renovadas ÷ previstas"))));
  }

  const sitEl = (l) => el("span", { class: "mt-sit", title: AJUDA[l.status] }, el("i", { style: `background:${COR_GRUPO[l.grupo]}` }), l.status);

  function listaEl(ls) {
    const cols = [["venc", "Vencimento"], ["cli", "Cliente"], ["prod", "Produto"], ["seg", "Seguradora"], gestor ? ["cons", "Consultor"] : null, ["sit", "Situação"], ["premio", "Prêmio"]].filter(Boolean);
    const cab = el("tr", {}, ...cols.map(([k, t]) => {
      const at = ordem.col === k;
      return el("th", { scope: "col", class: k === "premio" ? "num" : null, "aria-sort": at ? (ordem.dir > 0 ? "ascending" : "descending") : null },
        el("button", { type: "button", onclick: () => { ordem = { col: k, dir: at ? -ordem.dir : k === "premio" ? -1 : 1 }; desenhar(); } }, t, at ? (ordem.dir > 0 ? " ↑" : " ↓") : ""));
    }));
    const ord = ordenar(ls), vis = ord.slice(0, limite), resto = ord.length - vis.length;
    const corpo = vis.length ? vis.map((l) => el("tr", {},
      el("td", { class: "venc" }, dataTxt(l), el("small", {}, l.prevista ? "vencimento" : "venda")),
      el("td", { class: "c-cli" }, el("span", { class: "cli" }, l.cli || "—"), l.apolice ? el("small", {}, `Apólice ${l.apolice}`) : null),
      el("td", { class: "c-prod" }, nomeCategoria(l.cat), l.desc && l.desc !== l.cat ? el("small", {}, l.desc) : null),
      el("td", { class: "c-seg" }, l.seg || "—"), gestor ? el("td", { class: "c-cons" }, l.cons) : null,
      el("td", { class: "c-sit" }, sitEl(l)), el("td", { class: "num" }, brl0(l.premio))))
      : [el("tr", {}, el("td", { colspan: String(cols.length), class: "mt-vazio", style: "text-align:center;padding:28px" }, "Nenhum item com esses filtros. Experimente ampliar o período ou limpar os filtros."))];
    return el("section", { class: "mt-bloco" },
      el("div", { class: "mt-rola" }, el("table", { class: "mt-tab mt-cart" }, el("thead", {}, cab), el("tbody", {}, ...corpo))),
      resto > 0 ? el("p", { style: "margin-top:12px" }, el("button", { type: "button", class: "mt-link", id: "mtMais", onclick: () => { limite += 25; desenhar(); } }, `Mostrar mais ${Math.min(25, resto)} (faltam ${resto})`)) : null);
  }

  function analises(ls) {
    const ativos = GRUPOS.filter((g) => F.grupos.has(g)), ks = []; for (let k = F.de; k <= F.ate; k++) ks.push(k);
    const val = (k, g) => { const x = ls.filter((l) => l.k === k && l.grupo === g); return medida === "qtd" ? x.length : somaP(x); };
    const tot = ks.map((k) => ativos.reduce((s, g) => s + val(k, g), 0)), max = Math.max(1, ...tot) * 1.1;
    const W = 1100, Al = 240, pl = 56, pr = 16, pt = 16, pb = 28, bw = (W - pl - pr) / Math.max(1, ks.length), y = (v) => pt + (Al - pt - pb) * (1 - v / max);
    const fmtV = (v) => (medida === "qtd" ? String(Math.round(v)) : v >= 1000 ? `${Math.round(v / 1000)} mil` : brl0(v));
    let s = `<svg viewBox="0 0 ${W} ${Al}" role="img" aria-label="Fechado, não renovado e a renovar por mês">`;
    for (let g = 0; g <= 4; g++) { const v = (max / 4) * g; s += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--surface-2)"/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="var(--muted)">${fmtV(v)}</text>`; }
    ks.forEach((k, i) => {
      const x = pl + i * bw + bw * 0.2, w = bw * 0.6; let base = Al - pb;
      for (const g of ativos) { const v = val(k, g); if (!v) continue; const h = ((Al - pt - pb) * v) / max; s += `<rect x="${x}" y="${base - h + 1}" width="${w}" height="${Math.max(0, h - 2)}" rx="3" fill="${COR_GRUPO[g]}"><title>${rotMes(k)} · ${g}: ${medida === "qtd" ? v + " itens" : brl0(v)}</title></rect>`; base -= h; }
      s += `<text x="${x + w / 2}" y="${Al - 9}" text-anchor="middle" font-size="12" fill="${k === H ? "var(--ink)" : "var(--muted)"}" font-weight="${k === H ? 700 : 400}">${rotMes(k)}</text>`;
      if (tot[i]) s += `<text x="${x + w / 2}" y="${base - 6}" text-anchor="middle" font-size="11" fill="var(--fg)" font-weight="600">${fmtV(tot[i])}</text>`;
    });
    const grafico = el("div", { class: "mt-evo" }); grafico.innerHTML = s + "</svg>";
    const barras = (itens, fmt) => itens.length ? itens.map((x) => el("div", { class: "mt-cat" }, el("span", { class: "nome" }, x.nome),
      el("div", { class: "mt-barra", role: "img", "aria-label": `${x.nome}: ${fmt(x)}` }, el("i", { class: x.cls || null, style: `width:${x.larg}%;${x.cor ? `background:${x.cor}` : ""}` })),
      el("span", { class: "pct" }, x.rotulo), el("span", { class: "val" }, fmt(x)))) : [el("p", { class: "mt-vazio" }, "Sem dados no filtro.")];
    const cats = [...new Set(ls.filter((l) => l.prevista).map((l) => l.cat))].map((cat) => { const x = ls.filter((l) => l.prevista && l.cat === cat), t = taxa(x);
      return { nome: nomeCategoria(cat), t, rotulo: pct(t), larg: Math.min(100, t || 0), n: x.length, ren: x.filter((l) => l.status === "Renovada").length, cls: t == null ? "" : faixaRenovacao(R, t) }; }).sort((a, b) => (b.t ?? -1) - (a.t ?? -1));
    const perd = ls.filter((l) => l.grupo === "Não renovado"), segs = [...new Set(perd.map((l) => l.seg || "Sem seguradora"))].map((sg) => { const x = perd.filter((l) => (l.seg || "Sem seguradora") === sg); return { nome: sg, v: somaP(x), rotulo: brl0(somaP(x)), n: x.length, cor: COR_GRUPO["Não renovado"] }; }).sort((a, b) => b.v - a.v).slice(0, 8);
    const maxS = Math.max(1, ...segs.map((x) => x.v)); segs.forEach((x) => { x.larg = (x.v / maxS) * 100; });
    return el("div", { style: "display:flex;flex-direction:column;gap:16px" },
      el("section", { class: "mt-bloco" },
        el("div", { class: "mt-cab" }, el("div", {}, el("h2", {}, "Mês a mês"), el("p", { class: "mt-sub" }, "Fechado, não renovado e a renovar em cada mês do período filtrado.")),
          el("div", { class: "mt-seg", role: "group", "aria-label": "Medida" }, ...[["qtd", "Quantidade"], ["premio", "Prêmio"]].map(([v, t]) => el("button", { type: "button", "aria-pressed": String(medida === v), onclick: () => { medida = v; desenhar(); } }, t)))),
        el("div", { class: "mt-legenda" }, ...ativos.map((g) => el("span", {}, el("i", { style: `background:${COR_GRUPO[g]}` }), g))), grafico),
      el("div", { class: "mt-dois" },
        el("section", { class: "mt-bloco" }, el("h2", {}, "Taxa de renovação por produto"), el("p", { class: "mt-sub" }, "Renovadas ÷ renovações previstas no período filtrado."), ...barras(cats, (x) => `${x.ren} renovadas de ${x.n} previstas`)),
        el("section", { class: "mt-bloco" }, el("h2", {}, "Onde não renovou"), el("p", { class: "mt-sub" }, "Prêmio que não renovou, por seguradora."), ...barras(segs, (x) => `${x.n} ${x.n === 1 ? "apólice não renovada" : "apólices não renovadas"}`))),
      gestor ? el("section", { class: "mt-bloco" }, el("h2", {}, "Por consultor"), el("p", { class: "mt-sub" }, "Fechado, não renovado e a renovar de cada consultor no filtro."),
        el("div", { class: "mt-rola" }, el("table", { class: "mt-tab" },
          el("thead", {}, el("tr", {}, ...["Consultor", "Fechado", "Não renovado", "A renovar", "Taxa de renovação"].map((t, i) => el("th", { class: i ? "num" : null }, t)))),
          el("tbody", {}, ...modelo.colaboradores.map((c) => { const x = ls.filter((l) => l.colaboradora === c.nome_planilha), t = taxa(x);
            const cel = (g) => { const y = x.filter((l) => l.grupo === g); return el("td", { class: "num" }, brl0(somaP(y)), el("small", {}, `${y.length} itens`)); };
            return el("tr", {}, el("td", {}, c.nome), cel("Fechado"), cel("Não renovado"), cel("A renovar"), el("td", { class: "num", style: `color:${t == null ? "var(--muted)" : COR_SITUACAO[faixaRenovacao(R, t)]}` }, pct(t))); }))))) : null);
  }

  async function exportar(tipo, ls) {
    const linhas = ordenar(ls).map((l) => ({ venc: dataTxt(l), cli: l.cli, apolice: l.apolice, produto: nomeCategoria(l.cat), desc: l.desc, seg: l.seg, cons: l.cons, sit: l.status, grupo: l.grupo, premio: l.premio, prevista: l.prevista }));
    const resumo = GRUPOS.map((g) => { const x = ls.filter((l) => l.grupo === g); return { grupo: g, n: x.length, premio: somaP(x) }; });
    const info = { filtros: textoFiltros(), resumo, taxa: taxa(ls), gestor, geradoEm: new Date() };
    try {
      if (tipo === "xlsx") baixar(await relatorioXlsx(linhas, info), `carteira-supera-${new Date().toISOString().slice(0, 10)}.xlsx`);
      else baixar(await relatorioPdf(linhas, info), `carteira-supera-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (e) { ctx.toast("Não foi possível gerar o arquivo: " + e.message, true); }
  }
  desenhar(); // depois de todas as funções auxiliares estarem definidas
}

function iconePlanilha() {
  const s = el("span", { "aria-hidden": "true" });
  s.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#E8F5EC" stroke="#1E7D45" stroke-width="1.5"/><path d="M15 2v5h5" fill="none" stroke="#1E7D45" stroke-width="1.5"/><rect x="7" y="10" width="10" height="8" rx="1" fill="#1E7D45"/><path d="M7 12.7h10M7 15.3h10M10.3 10v8M13.7 10v8" stroke="#fff" stroke-width="1"/></svg>';
  return s;
}
function iconePdf() {
  const s = el("span", { "aria-hidden": "true" });
  s.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#FDECEA" stroke="#C62828" stroke-width="1.5"/><path d="M15 2v5h5" fill="none" stroke="#C62828" stroke-width="1.5"/><rect x="3" y="11" width="15" height="7" rx="1.5" fill="#C62828"/><text x="10.5" y="16.6" text-anchor="middle" font-family="Arial,sans-serif" font-size="5.6" font-weight="700" fill="#fff">PDF</text></svg>';
  return s;
}
export { MES_ABREV, nomeMes };
