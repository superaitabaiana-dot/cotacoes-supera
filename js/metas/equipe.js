// Tela "Metas da equipe" (só gestor): ranking por período, atingimento por categoria, regras de comissionamento,
// ligação colaboradora da planilha × usuário do sistema e conferência da cópia com o resumo da planilha.
import { el, repor } from "../util.js";
import { nomeMes, anoDe, rotTrimestre, trimestreDe } from "./calculo.js";
import { NOME_PRODUTO, valorBase } from "./regras.js";
import { brl0, pct, nomeCategoria, comAno, janela, seletorPeriodo, ritmoIdeal, situacaoRitmo } from "./comum.js";
import { carregarMetas, limparCacheMetas } from "./dados.js";

// A cor segue o percentual arredondado que aparece na tela.
const faixaCategoria = (v) => { const p = Math.round(v * 100); return p < 70 ? "abaixo" : p < 100 ? "atencao" : "ok"; };

export async function telaEquipeMetas(ctx) {
  const { trocar, pagina, eu, ir, toast } = ctx;
  trocar(pagina(el("p", { class: "mut" }, "Carregando a equipe…")));
  let base;
  try { base = await carregarMetas(ctx.api, eu, ctx.cfg); } catch (e) { return trocar(pagina(el("div", { class: "vazio" }, el("h2", {}, "Não foi possível carregar as metas"), el("p", { class: "mut" }, e.message)))); }
  const { modelo, perfis, dados } = base, R = modelo.regras, H = modelo.hojeIdx, lim = modelo.limites();
  const estado = ctx.estadoEquipe ||= { per: "mes", idx: modelo.mesInicial(), regras: "nova" };
  if (estado.idx < lim.primeiro || estado.idx > lim.ultimo) estado.idx = modelo.mesInicial();
  const raiz = el("div", { class: "mt" });
  trocar(pagina(raiz));
  const desenhar = () => repor(raiz, ...montar());
  desenhar();

  function montar() {
    const { ks, rot } = janela(estado.per, estado.idx), futuro = ks[0] > H, aberto = ks.includes(H), ri = modelo.colaboradores[0] ? ritmoIdeal(modelo, modelo.colaboradores[0], ks) : 0;
    const titulo = estado.per === "mes" ? `Equipe em ${nomeMes(estado.idx).toLowerCase()}${comAno(estado.idx, H)}` : estado.per === "tri" ? `Equipe no ${rotTrimestre(trimestreDe(estado.idx))}${comAno(estado.idx, H)}` : `Equipe em ${anoDe(estado.idx)}`;
    return [
      el("div", { class: "topo" }, el("div", {}, el("h1", {}, titulo), el("p", { class: "mt-sub" }, "Só o gestor vê esta tela. Clique num nome para abrir o painel daquele consultor.")),
        seletorPeriodo(estado, lim, desenhar, "Período da equipe")),
      base.vazio ? el("section", { class: "mt-bloco" }, el("h2", {}, "As metas ainda não chegaram"), el("p", { class: "mt-sub" }, "A planilha ainda não foi enviada ao sistema. Instale o script da planilha (LEIA-ME, seção 9) e os números aparecem aqui.")) : ranking(ks, futuro, aberto, ri),
      base.vazio ? null : matriz(ks, futuro),
      ligacoes(),
      regras(),
      conferencia(),
    ];
  }

  function ranking(ks, futuro, aberto, ri) {
    const linhas = modelo.colaboradores.map((c) => ({ c, p: modelo.periodo(c, ks) })).map((x) => ({ ...x, a: x.p.meta > 0 ? x.p.realizado / x.p.meta : null }))
      .sort((x, y) => (futuro ? y.p.meta - x.p.meta : (y.a ?? -1) - (x.a ?? -1)));
    const nota = futuro ? "O período ainda não começou: aparecem só as metas de cada consultor."
      : estado.per === "mes" ? "\"Atingido\" (meta do mês) ajusta as comissões do mês. A meta geral do trimestre, que ajusta a renda extra, aparece ao mudar o período para Trimestre. Abaixo de 70%, paga-se a metade."
        : estado.per === "tri" ? "\"Atingido\" é a meta geral do trimestre, que ajusta a renda extra. As comissões seguem a meta de cada mês. Abaixo de 70%, paga-se a metade."
          : "Acumulado do ano. Para o pagamento valem a meta de cada mês (comissões) e a de cada trimestre (renda extra).";
    return el("section", { class: "mt-bloco" },
      el("div", { class: "mt-rola" }, el("table", { class: "mt-tab mt-rank" },
        el("thead", {}, el("tr", {}, el("th", {}, "Consultor"), el("th", { class: "num" }, estado.per === "mes" ? "Meta do mês" : estado.per === "tri" ? "Meta do trimestre" : "Meta do ano"),
          el("th", { class: "num" }, "Vendido"), el("th", { class: "num" }, "Atingido"), el("th", { class: "mini" }, "No ritmo?"))),
        el("tbody", {}, ...linhas.map(({ c, p, a }) => {
          const st = a == null ? "" : situacaoRitmo(a, aberto ? ri : 1);
          return el("tr", {},
            el("td", {}, el("a", { href: "#/metas/" + encodeURIComponent(c.nome_planilha), style: "font-weight:600" }, c.nome), c.perfil_id ? null : el("small", {}, "sem usuário ligado")),
            el("td", { class: "num" }, p.meta > 0 ? brl0(p.meta) : "—"), el("td", { class: "num" }, futuro ? "—" : brl0(p.realizado)),
            el("td", { class: "num", style: a == null || futuro ? "color:var(--muted)" : `color:var(--${st === "atencao" ? "warn" : st === "abaixo" ? "bad" : "ok"})` }, futuro ? "—" : pct(a == null ? null : a * 100)),
            el("td", { class: "mini" }, el("div", { class: "mt-barra" }, el("i", { class: st, style: `width:${futuro || a == null ? 0 : Math.min(100, a * 100)}%` }))));
        })))),
      el("p", { class: "mt-sub", style: "font-size:13px;margin-top:10px" }, nota));
  }

  function matriz(ks, futuro) {
    const somaCat = {};
    for (const c of modelo.colaboradores) for (const [cat, v] of Object.entries(modelo.periodo(c, ks).metaCat)) somaCat[cat] = (somaCat[cat] || 0) + v;
    const cats = Object.entries(somaCat).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([cat]) => cat);
    return el("section", { class: "mt-bloco", "aria-labelledby": "mtMat" },
      el("h2", { id: "mtMat" }, "Atingimento por Categoria"),
      el("p", { class: "mt-sub" }, `Meta × vendido de cada consultor em cada categoria, ${estado.per === "mes" ? "no mês" : estado.per === "tri" ? "no trimestre" : "no ano"}. Vermelho abaixo de 70%, amarelo de 70% a 99,99%, verde a partir de 100%.${futuro ? " O período ainda não começou." : ""}`),
      cats.length ? el("div", { class: "mt-rola" }, el("table", { class: "mt-tab mt-mat" },
        el("thead", {}, el("tr", {}, el("th", {}, "Consultor"), ...cats.map((c) => el("th", {}, nomeCategoria(c))))),
        el("tbody", {}, ...modelo.colaboradores.map((c) => {
          const p = modelo.periodo(c, ks);
          return el("tr", {}, el("td", {}, c.nome), ...cats.map((cat) => {
            const m = p.metaCat[cat] || 0;
            if (!m) return el("td", { class: "v nada", title: "Sem meta nesta categoria" }, "—");
            if (futuro) return el("td", { class: "v nada", title: "O período ainda não começou" }, "—");
            const v = (p.realCat[cat] || 0) / m;
            return el("td", { class: `v ${faixaCategoria(v)}` }, pct(v * 100));
          }));
        })))) : el("p", { class: "mt-vazio" }, "Nenhuma meta no período."));
  }

  function ligacoes() {
    const ativos = perfis.filter((p) => p.ativo);
    return el("section", { class: "mt-bloco", "aria-labelledby": "mtLig" },
      el("h2", { id: "mtLig" }, "Quem é quem na planilha"),
      el("p", { class: "mt-sub" }, "Ligue cada colaboradora da planilha ao usuário dela no sistema. Só depois disso ela vê as próprias metas, a carteira e o histórico no simulador. Cada usuário fica ligado a uma colaboradora só."),
      modelo.colaboradores.length ? el("div", { class: "mt-rola" }, el("table", { class: "mt-tab" },
        el("thead", {}, el("tr", {}, ...["Aba da planilha", "Nome na planilha", "Produtor na ALIMENTAÇÃO", "Usuário do sistema"].map((t) => el("th", {}, t)))),
        el("tbody", {}, ...modelo.colaboradores.map((c) => el("tr", {},
          el("td", {}, c.aba || "—"), el("td", {}, c.nome_planilha), el("td", {}, c.produtor || "—"),
          el("td", {}, el("select", { "aria-label": `Usuário de ${c.nome_planilha}`, style: "min-width:220px", onchange: async (e) => {
            e.target.disabled = true;
            try { await ctx.api.metasLigar(c.nome_planilha, e.target.value || null); limparCacheMetas(); toast("Ligação salva."); telaEquipeMetas(ctx); }
            catch (err) { toast(err.message, true); e.target.disabled = false; }
          } }, el("option", { value: "" }, "Nenhum"), ...ativos.map((p) => el("option", { value: p.id, selected: p.id === c.perfil_id }, `${p.nome || p.email}${p.papel === "gestor" ? " (gestor)" : ""}`)))))))))
        : el("p", { class: "mt-vazio" }, "As colaboradoras aparecem aqui depois do primeiro envio da planilha."));
  }

  function regras() {
    const tabela = (cab, linhas) => el("div", { class: "mt-rola" }, el("table", { class: "mt-tab mt-regras" }, el("thead", {}, el("tr", {}, ...cab.map((c) => el("th", {}, c)))), el("tbody", {}, ...linhas.map((l) => el("tr", {}, ...l.map((c) => el("td", {}, c)))))));
    const num1 = (v) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
    let conteudo;
    if (estado.regras === "extra") {
      const fx = ["3 a 5", "6 a 8", "9 a 14", "15 a 20", "21 a 25", "26 a 30", "…", "96 a 100"], am = [3, 6, 9, 15, 21, 26, null, 96], prods = Object.keys(R.extraInicio);
      conteudo = [tabela(["Vendas novas no trimestre", ...prods.map((p) => NOME_PRODUTO[p] + (p === "saude" ? " (vidas)" : ""))], fx.map((f, i) => [f, ...prods.map((p) => am[i] == null ? "…" : brl0(valorBase(R, p, am[i])))])),
        el("p", { class: "mt-sub", style: "font-size:13px;margin-top:8px" }, "Moto e Financiamento não têm renda extra. Moto conta só para a meta de prêmio, junto com Auto.")];
    } else {
      const t = R.repasse[estado.regras];
      conteudo = [tabela(["Comissão da corretora", "Auto e Moto", "Resid. e Empres.", "Vida", "Saúde", "Financ."], R.nomesFaixa.map((f, i) => [f, num1(t.auto[i]), num1(t.resid[i]), `${R.repasse.fixo.vida}%`, `${R.repasse.fixo.saude}%`, `${R.repasse.fixo.financ}%`]))];
    }
    return el("section", { class: "mt-bloco", "aria-labelledby": "mtRegras" },
      el("h2", { id: "mtRegras" }, "Regras de comissionamento"),
      el("p", { class: "mt-sub" }, `${R.versao}. O simulador, os painéis e o cálculo dos ganhos leem daqui. O consórcio fica de fora por enquanto.`),
      el("div", { class: "mt-fatos", style: "grid-template-columns:repeat(3,minmax(0,1fr));margin-top:12px" },
        el("div", { class: "mt-fato" }, el("div", { class: "v" }, `${R.piso}%`), el("div", { class: "n" }, "Piso de atingimento da meta")),
        el("div", { class: "mt-fato" }, el("div", { class: "v" }, `${Math.round(R.abaixoDoPiso * 100)}%`), el("div", { class: "n" }, "Pago abaixo do piso")),
        el("div", { class: "mt-fato" }, el("div", { class: "v" }, "× atingimento"), el("div", { class: "n" }, "Pago do piso em diante"))),
      el("p", { class: "mt-sub", style: "font-size:13px;margin-top:10px" }, "Comissões de vendas novas e renovações: atingimento da meta do mês. Renda extra: valor-base da tabela de cada produto × atingimento da meta geral de prêmio do trimestre."),
      el("div", { class: "mt-seg", role: "group", "aria-label": "Tabela", style: "margin:12px 0 4px" },
        ...[["nova", "Repasse: vendas novas"], ["renov", "Repasse: renovações"], ["extra", "Renda extra"]].map(([v, t]) => el("button", { type: "button", "aria-pressed": String(estado.regras === v), onclick: () => { estado.regras = v; desenhar(); } }, t))),
      ...conteudo);
  }

  function conferencia() {
    const par = dados.parametros || {}, cont = par.contagens || {}, resumo = Array.isArray(par.resumo_planilha) ? par.resumo_planilha : [];
    const naPlanilha = new Map(resumo.slice(1).filter((l) => l?.[0] && !String(l[0]).startsWith("Total")).map((l) => [String(l[0]).trim().toUpperCase(), String(l[1] || "").replace(/\./g, "")]));
    return el("section", { class: "mt-bloco", "aria-labelledby": "mtConf" },
      el("h2", { id: "mtConf" }, "Atualização da planilha"),
      el("p", { class: "mt-sub" }, par.sincronizado_em
        ? `Última leitura da planilha em ${new Date(par.sincronizado_em).toLocaleString("pt-BR")}: ${(cont.previstas ?? 0).toLocaleString("pt-BR")} renovações previstas, ${(cont.lancamentos ?? 0).toLocaleString("pt-BR")} lançamentos e ${cont.colaboradores ?? 0} colaboradoras. O sistema só lê a planilha, sem alterar nada nela: a cada 15 minutos confere se o backoffice fez alguma atualização e, se fez, traz os números novos.`
        : "A planilha ainda não foi enviada. Siga o passo a passo do LEIA-ME (seção 9) para instalar o script."),
      naPlanilha.size ? el("div", { class: "mt-rola" }, el("table", { class: "mt-tab" },
        el("thead", {}, el("tr", {}, el("th", {}, "Colaboradora"), el("th", { class: "num" }, "Previstas na planilha"), el("th", { class: "num" }, "Previstas no sistema"), el("th", {}, "Confere?"))),
        el("tbody", {}, ...modelo.colaboradores.map((c) => {
          const sis = modelo.prevs(c).length, pla = naPlanilha.get(c.nome_planilha);
          const igual = pla != null && +pla === sis;
          return el("tr", {}, el("td", {}, c.nome), el("td", { class: "num" }, pla ?? "—"), el("td", { class: "num" }, String(sis)),
            el("td", { style: `font-weight:600;color:var(--${igual ? "ok" : "bad"})` }, igual ? "Sim" : "Não"));
        })))) : null);
  }
}
