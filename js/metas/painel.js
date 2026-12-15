// Tela "Minhas metas" (e "Metas de <consultor>" para o gestor). Segue o protótipo aprovado em 10/12/2026
// (planejamento/prototipo-metas.html), agora com os números da planilha.
import { el, repor } from "../util.js?v=1.13.10";
import { anoDe, nomeMes, diasUteis, diasUteisPassados, mesesDoTrimestre, trimestreDe, rotTrimestre, MES_ABREV } from "./calculo.js?v=1.13.10";
import { NOME_PRODUTO, ajuste, rotuloAjuste, faixaRenovacao, proximaFaixa } from "./regras.js?v=1.13.10";
import { brl0, brl2, pct, nomeCategoria, comAno, janela, seletorPeriodo, ritmoIdeal, diasUteisRestantes, situacaoRitmo, medidor, graficoAno, visaoGeral, legenda, COR_SITUACAO } from "./comum.js?v=1.13.10";
import { carregarMetas } from "./dados.js?v=1.13.10";
import { definirFiltroCarteira } from "./carteira.js?v=1.13.10";

const FAIXA_PREMIO = (r) => ({ amarelo: r.piso, verde: 100, max: 120, textos: ["Abaixo do piso", "Acima do piso", "Meta atingida"] });
const FAIXA_RENOV = (r) => ({ amarelo: r.renovacao.amarelo, verde: r.renovacao.verde, max: 100, textos: ["Abaixo do esperado", "Dentro do aceitável", "Excelente!"] });

export async function telaMetas(ctx, nomeColaboradora) {
  const { trocar, pagina, eu, ir } = ctx;
  trocar(pagina(el("p", { class: "mut" }, "Carregando as metas…")));
  let base;
  try { base = await carregarMetas(ctx.api, eu, ctx.cfg); } catch (e) { return trocar(pagina(el("div", { class: "vazio" }, el("h2", {}, "Não foi possível carregar as metas"), el("p", { class: "mut" }, e.message)))); }
  const { modelo, minha, dados } = base;
  const gestor = eu.papel === "gestor";
  const c = nomeColaboradora ? modelo.porNome.get(nomeColaboradora) : minha;

  if (base.vazio) return trocar(pagina(aviso("As metas ainda não chegaram", "A planilha \"Renovações e Metas\" ainda não foi enviada ao sistema. Depois que o script da planilha for instalado, os números aparecem aqui sozinhos.")));
  if (!c) {
    return trocar(pagina(aviso(gestor ? "Escolha um consultor" : "Seu usuário ainda não está ligado à planilha",
      gestor ? "Como gestor, você vê o painel de cada consultor pela tela Metas da equipe." : "Peça ao gestor para ligar o seu usuário ao seu nome na planilha de metas (tela Metas da equipe).",
      gestor ? el("button", { class: "primario", onclick: () => ir("#/metas-equipe") }, "Abrir Metas da equipe") : null)));
  }

  const R = modelo.regras, H = modelo.hojeIdx, lim = modelo.limites();
  const estado = ctx.estadoMetas ||= { per: "mes", idx: modelo.mesInicial(), ganho: "mes" };
  if (estado.idx < lim.primeiro || estado.idx > lim.ultimo) estado.idx = modelo.mesInicial();
  const raiz = el("div", { class: "mt" });
  trocar(pagina(raiz));
  const desenhar = () => repor(raiz, ...montar());

  function montar() {
    const { ks, rot } = janela(estado.per, estado.idx);
    const p = modelo.periodo(c, ks), aberto = ks.includes(H), futuro = ks[0] > H, semMeta = p.meta <= 0;
    const at = semMeta ? 0 : p.realizado / p.meta, ri = ritmoIdeal(modelo, c, ks);
    return [
      cabecalho(rot),
      blocoVisaoGeral(ks),
      fatos(ks, p, futuro, semMeta, at, ri, aberto),
      trilho(ks, p, aberto, futuro, semMeta, at, ri),
      blocoGanho(ks, futuro),
      el("div", { class: "mt-dois" }, blocoCategorias(ks, p, aberto, futuro, ri), blocoRenovacoes(ks, p, aberto, futuro)),
    ];
  }

  function cabecalho() {
    const sinc = dados.parametros?.sincronizado_em, velho = sinc && Date.now() - new Date(sinc).getTime() > 36 * 3600e3;
    return el("div", { class: "topo" },
      el("div", {},
        el("h1", {}, c === minha ? "Minhas metas" : `Metas de ${c.nome}`),
        sinc ? el("p", { class: "mt-atualizado" + (velho ? " velho" : "") }, `Atualizado em ${new Date(sinc).toLocaleDateString("pt-BR")} às ${new Date(sinc).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}, com a planilha do backoffice`) : null,
        gestor && c !== minha ? el("p", {}, el("a", { href: "#/metas-equipe" }, "← Voltar para a equipe")) : null),
      seletorPeriodo(estado, lim, () => { estado.ganho = estado.per === "mes" ? "mes" : "tri"; desenhar(); }));
  }

  function blocoVisaoGeral(ks) {
    const a = anoDe(ks[0]), ksAno = [...Array(12).keys()].map((m) => a * 12 + m), pa = modelo.periodo(c, ksAno);
    const resumo = ksAno[0] > H ? `Meta de ${a}: ${brl0(pa.meta)}. O ano ainda não começou.`
      : pa.meta > 0 ? `${brl0(pa.realizado)} vendidos de ${brl0(pa.meta)} de meta anual (${pct(pa.atingimento)}).` : `${brl0(pa.realizado)} vendidos em ${a}. Não há meta cadastrada para este ano.`;
    return visaoGeral(`Visão geral ${a}`, resumo,
      el("p", { class: "mt-sub" }, resumo + " O período escolhido aparece em destaque."),
      graficoAno(modelo, c, ks),
      legenda([["var(--line-2)", "Meta do mês"], ["var(--sky)", "Vendido"], ["var(--sky-soft)", "Mês em andamento"]]));
  }

  function fatos(ks, p, futuro, semMeta, at, ri, aberto) {
    const tFoco = trimestreDe(mesFoco(ks, futuro)), pTri = modelo.periodo(c, mesesDoTrimestre(tFoco));
    const novas = modelo.lancs(c).filter((l) => ks.includes(l.k) && l.tipo === "NOVO").length;
    const fatoTri = el("div", { class: "mt-fato" }, el("div", { class: "v" }, futuro || pTri.atingimento == null ? "—" : pct(pTri.atingimento)),
      el("div", { class: "n" }, `Atingimento do ${rotTrimestre(tFoco)}${comAno(tFoco * 3, H)}`), el("div", { class: "d" }, "Meta geral. Ajusta a sua renda extra"));
    // Período que ainda não começou: mesma montagem do protótipo, com os reloginhos parados no zero.
    if (futuro) return el("div", { class: "mt-fatos" },
      el("div", { class: "mt-fato" + (semMeta ? "" : " com-medidor") },
        el("div", {}, el("div", { class: "v" }, brl0(0)), el("div", { class: "n" }, "Prêmio vendido"), el("div", { class: "d" }, semMeta ? "Sem meta neste período" : `Meta: ${brl0(p.meta)}`)),
        semMeta ? null : medidor(0, FAIXA_PREMIO(R), { oque: "da meta de prêmio", pendente: true })),
      el("div", { class: "mt-fato" + (p.previstas ? " com-medidor" : "") },
        el("div", {}, el("div", { class: "v" }, `0 de ${p.previstas}`), el("div", { class: "n" }, "Renovações feitas"), el("div", { class: "d" }, p.previstas ? `Prêmio previsto ${brl0(p.premioPrevisto)}` : "Sem renovações previstas")),
        p.previstas ? medidor(0, FAIXA_RENOV(R), { oque: "das renovações previstas", pendente: true }) : null),
      el("div", { class: "mt-fato" }, el("div", { class: "v" }, "0"), el("div", { class: "n" }, "Vendas novas"), el("div", { class: "d" }, "Contam para a renda extra")),
      fatoTri);
    const taxa = p.taxaRenovacao;
    return el("div", { class: "mt-fatos" },
      el("div", { class: "mt-fato" + (semMeta ? "" : " com-medidor") },
        el("div", {}, el("div", { class: "v" }, brl0(p.realizado)), el("div", { class: "n" }, "Prêmio vendido"), el("div", { class: "d" }, semMeta ? "Sem meta neste período" : `Meta: ${brl0(p.meta)}`)),
        semMeta ? null : medidor(at * 100, FAIXA_PREMIO(R), { ritmo: aberto && at < 1 ? ri * 100 : null, oque: "da meta de prêmio" })),
      el("div", { class: "mt-fato" + (taxa == null ? "" : " com-medidor") },
        el("div", {}, el("div", { class: "v" }, taxa == null ? "—" : `${p.renovadas} de ${p.previstas}`), el("div", { class: "n" }, "Renovações feitas"), el("div", { class: "d" }, taxa == null ? "Sem renovações previstas" : `Taxa de renovação ${pct(taxa)}`)),
        taxa == null ? null : medidor(taxa, FAIXA_RENOV(R), { oque: "das renovações previstas" })),
      el("div", { class: "mt-fato" }, el("div", { class: "v" }, String(novas)), el("div", { class: "n" }, "Vendas novas"), el("div", { class: "d" }, "Contam para a renda extra")),
      fatoTri);
  }

  function trilho(ks, p, aberto, futuro, semMeta, at, ri) {
    const alvo = estado.per === "mes" ? `de ${nomeMes(estado.idx).toLowerCase()}${comAno(estado.idx, H)}` : estado.per === "tri" ? "do trimestre" : "do ano";
    const falta = Math.max(0, p.meta - p.realizado), dias = diasUteisRestantes(modelo, ks);
    let frase, sub;
    if (semMeta) {
      frase = [`Vendido ${rotPer(ks)}: `, el("strong", {}, brl0(p.realizado)), "."];
      sub = "Não há meta cadastrada na planilha para este período." + (modelo.inicioMetas != null ? ` As metas começam em ${nomeMes(modelo.inicioMetas).toLowerCase()} de ${anoDe(modelo.inicioMetas)}.` : "");
    } else if (futuro) {
      const du = ks.reduce((s, k) => s + diasUteis(k), 0);
      frase = [`Meta ${alvo}: `, el("strong", {}, brl0(p.meta)), "."];
      sub = `${estado.per === "mes" ? "O mês" : estado.per === "tri" ? "O trimestre" : "O ano"} ainda não começou. Para bater a meta, são cerca de ${brl0(p.meta / du)} por dia útil (${du} dias úteis).`;
    } else if (at >= 1) { frase = ["Meta batida: ", el("strong", {}, pct(at * 100)), " do previsto."]; sub = aberto ? "Tudo o que vier agora é acima da meta." : `Meta de ${brl0(p.meta)}, vendido ${brl0(p.realizado)}.`; }
    else if (aberto) {
      frase = ["Faltam ", el("strong", {}, brl0(falta)), ` para a meta ${alvo}.`];
      sub = `${at >= ri ? "Você está à frente do ritmo" : "Você está abaixo do ritmo"} esperado para hoje (${pct(ri * 100)} da meta). Para fechar, são ${brl0(falta / dias)} por dia útil nos ${dias} dias úteis que restam ${estado.per === "mes" ? "no mês" : estado.per === "tri" ? "no trimestre" : "no ano"}.`;
    } else { frase = ["Período fechado com ", el("strong", {}, pct(at * 100)), " da meta."]; sub = `Meta de ${brl0(p.meta)}, vendido ${brl0(p.realizado)}.`; }
    const w = Math.min(1, at), st = situacaoRitmo(at, aberto ? ri : 1);
    const pista = el("div", { class: "mt-pista", role: "img", "aria-label": semMeta ? "Sem meta" : `Vendido ${brl0(p.realizado)} de ${brl0(p.meta)} (${pct(at * 100)}).` },
      el("div", { class: "base" }),
      futuro || semMeta || p.realizado <= 0 ? null : el("div", { class: "feito" + (at >= 1 ? " ok" : ""), style: `width:${w * 100}%` }),
      aberto && !semMeta && at < 1 ? el("div", { class: "ideal", style: `left:${Math.min(1, ri) * 100}%` }, el("span", {}, "Ritmo de hoje")) : null,
      futuro || semMeta ? null : el("div", { class: "voce", style: `left:${w * 100}%;color:${COR_SITUACAO[st]}` }, `Você: ${pct(at * 100)}`),
      el("div", { class: "chegada", title: "Meta" }));
    return el("section", { class: "mt-bloco", "aria-label": "Meta do período" },
      el("p", { class: "mt-frase" }, ...frase), el("p", { class: "mt-frase-sub" }, sub),
      semMeta ? null : pista, semMeta ? null : el("div", { class: "mt-escala" }, el("span", {}, "R$ 0"), el("span", {}, `Meta ${brl0(p.meta)}`)));
  }

  function rotPer(ks) {
    return estado.per === "mes" ? `em ${nomeMes(ks[0]).toLowerCase()}${comAno(ks[0], H)}` : estado.per === "tri" ? `no ${rotTrimestre(trimestreDe(ks[0]))}${comAno(ks[0], H)}` : `em ${anoDe(ks[0])}`;
  }
  function mesFoco(ks, futuro) { return estado.per === "mes" ? ks[0] : futuro ? ks[0] : Math.min(H, ks[ks.length - 1]); }

  // ---------- Quanto você ganha ----------
  function blocoGanho(ks, futuro) {
    const m = mesFoco(ks, futuro), t = trimestreDe(m);
    const seg = el("div", { class: "mt-seg", role: "group", "aria-label": "Período dos ganhos" },
      el("button", { type: "button", "aria-pressed": String(estado.ganho === "mes"), onclick: () => { estado.ganho = "mes"; desenhar(); } }, nomeMes(m)),
      el("button", { type: "button", "aria-pressed": String(estado.ganho === "tri"), onclick: () => { estado.ganho = "tri"; desenhar(); } }, rotTrimestre(t)));
    const corpo = estado.ganho === "mes" ? ganhoMes(m) : ganhoTri(t);
    // Como no protótipo: o atalho para o simulador fecha a coluna da direita em todos os casos (mês ou trimestre; fechado, atual ou futuro).
    corpo.lastElementChild?.append(el("p", { style: "margin:12px 0 0" }, el("button", { type: "button", class: "mt-link", onclick: () => ir("#/simulador") }, "Simular outro cenário no simulador de ganhos")));
    return el("section", { class: "mt-bloco", "aria-labelledby": "mtGanho" },
      el("div", { class: "mt-cab" },
        el("div", {}, el("h2", { id: "mtGanho" }, "Quanto você ganha"),
          el("p", { class: "mt-sub" }, "Pelo Manual de Comissionamento: as comissões são pagas mês a mês, ajustadas pela meta do mês. A renda extra pelas vendas novas sai da tabela de cada produto, é paga no fim do trimestre e é ajustada pela meta geral de prêmio do trimestre.")),
        seg),
      corpo);
  }
  const linhaP = (rot, val, cls) => el("div", { class: cls || null }, el("span", {}, rot), el("b", {}, val));
  const item = (rot, valor, ...dica) => el("li", {}, el("span", { class: "p" }, rot), el("span", { class: "v" }, valor), el("span", { class: "mt-dica" }, ...dica));
  /** Comissão por real vendido nos últimos 3 meses completos (base das estimativas). */
  const comissaoPorReal = () => modelo.comissaoPorReal(c);
  function regua(ating) {
    return el("div", { class: "mt-regua", "aria-hidden": "true" }, el("div", { class: "faixa baixo" }), el("div", { class: "faixa cima" }),
      el("div", { class: "marca", style: "left:46.667%" }, el("span", {}, `piso ${R.piso}%`)), el("div", { class: "marca", style: "left:66.667%" }, el("span", {}, "100%")),
      el("div", { class: "ponto", style: `left:${Math.min(100, (ating / 150) * 100)}%` }));
  }
  function textoEfeito(a, oque) {
    return a < R.piso ? el("p", { class: "mt-efeito baixo" }, "Com ", el("b", {}, pct(a)), " você está abaixo do piso: recebe ", el("b", {}, rotuloAjuste(R, a)), ` ${oque}. A partir de ${R.piso}%, você recebe o mesmo percentual que atingir da meta.`)
      : el("p", { class: "mt-efeito cima" }, "Com ", el("b", {}, pct(a)), " você recebe ", el("b", {}, pct(a)), ` ${oque}${a > 100 ? ", acima do valor integral" : ""}.`);
  }

  function ganhoMes(m) {
    const nome = nomeMes(m).toLowerCase() + comAno(m, H), mm = modelo.mes(c, m), t = trimestreDe(m), ms = mesesDoTrimestre(t);
    const pTri = modelo.periodo(c, ms), extraTxt = textoRendaExtra(t, pTri);
    if (m > H) { // futuro: estimativa
      // Estimativa batendo 100% da meta, com a mesma decomposição do mês em andamento (vendas novas, renovações, total e ajuste),
      // pela comissão por real vendido dos últimos 3 meses (pedido da Supera em 11/12/2026).
      const cp = modelo.comissaoPorRealPartes(c), cpr = cp.total, com100 = cpr * mm.meta, nova100 = cp.nova * mm.meta, renov100 = cp.renov * mm.meta;
      return el("div", { class: "mt-ganho" },
        el("div", {}, el("h3", {}, `Meta de ${nome}`),
          el("p", { class: "mt-efeito" }, `${nomeMes(m)}${comAno(m, H)} ainda não começou. A meta do mês é de `, el("b", { style: "font-family:var(--font-body);font-size:15px" }, brl0(mm.meta)), "."),
          el("div", { class: "mt-total" }, cpr ? brl2(com100) : "—"),
          el("p", { class: "mt-sub" }, cpr ? `de comissão estimada se você bater 100% da meta de ${nome}` : "sem vendas nos últimos 3 meses para estimar a comissão"),
          cpr ? el("div", { class: "mt-partes" },
            linhaP("Comissão de vendas novas no mês", brl2(nova100)), linhaP("Comissão de renovações no mês", brl2(renov100)),
            linhaP("Total das comissões", brl2(com100), "subtotal"),
            el("div", { class: "destaque" }, el("span", {}, `Ajuste pela meta de ${nome} (× ${rotuloAjuste(R, 100)})`), el("b", {}, brl2(com100))),
            linhaP("Renda extra", "no fim do trimestre", "nota")) : null),
        el("div", {}, el("h3", {}, `Para bater a meta de ${nome}`), el("p", { class: "mt-sub", style: "font-size:13px" }, "Um plano simples para o mês."),
          el("ul", { class: "mt-lista-extra" },
            item("Por dia útil", brl0(mm.meta / diasUteis(m)), `São ${diasUteis(m)} dias úteis no mês.`),
            item("Renovações previstas", String(mm.previstas), `Prêmio previsto de ${brl0(mm.premioPrevisto)}. Renovar em dia é o caminho mais curto para a meta.`),
            item(`Renda extra do ${rotTrimestre(t)}`, "vendas novas", `Auto paga a partir de ${R.minimo.auto} vendas novas no trimestre; os demais produtos, a partir de ${R.minimo.resid}. Moto não conta.`))));
    }
    const com = modelo.comissaoDoMes(c, m), aberto = m === H, semMeta = com.atingimento == null;
    const aMes = com.atingimento ?? 0;
    const efeito = semMeta ? el("p", { class: "mt-efeito" }, "Não há meta para este mês: a comissão aparece sem o ajuste pela meta.")
      : aberto ? textoEfeito(aMes, `das comissões de ${nome}`)
        : el("p", { class: "mt-efeito " + (aMes < R.piso ? "baixo" : "cima") }, `${nomeMes(m)} fechou em `, el("b", {}, pct(aMes)), " da meta: as comissões do mês saíram a ", el("b", {}, rotuloAjuste(R, aMes)), aMes < R.piso ? " (abaixo do piso)." : aMes > 100 ? ", acima do valor integral." : ".");
    const esquerda = el("div", {},
      el("h3", {}, semMeta ? `Comissões de ${nome}` : `Atingimento da meta de ${nome}`),
      semMeta ? null : regua(aMes), efeito,
      el("div", { class: "mt-total" }, brl2(com.ajustada)),
      el("p", { class: "mt-sub" }, aberto ? `de comissão pelas vendas de ${nome}, se o atingimento do mês ficar como está hoje` : `de comissão pelas vendas de ${nome}${aberto ? "" : " (mês fechado)"}`),
      el("div", { class: "mt-partes" },
        linhaP("Comissão de vendas novas no mês", brl2(com.nova)),
        linhaP("Comissão de renovações no mês", brl2(com.renov)),
        linhaP("Total das comissões", brl2(com.bruto), "subtotal"),
        semMeta ? null : linhaP(`Ajuste pela meta de ${nome} (× ${rotuloAjuste(R, aMes)})`, brl2(com.ajustada), "destaque"),
        linhaP("Renda extra", "no fim do trimestre", "nota"),
        com.semRegra > 0 ? el("div", {}, el("span", { class: "mut", style: "font-size:13px" }, `Fora do manual (sem comissão calculada): ${brl0(com.semRegra)} em prêmio`)) : null));
    let direita;
    if (!aberto || semMeta) {
      direita = el("div", {}, el("h3", {}, semMeta ? `Vendas de ${nome}` : `Como ${nome} fechou`), el("p", { class: "mt-sub", style: "font-size:13px" }, "Resumo do mês, com os números da planilha."),
        el("ul", { class: "mt-lista-extra" },
          semMeta ? item(`Vendido em ${nome}`, brl0(mm.realizado), "Prêmio líquido lançado na ALIMENTAÇÃO.") : item(`Meta de ${nome}`, pct(aMes), `Vendido ${brl0(mm.realizado)} de ${brl0(mm.meta)}. ${aMes >= 100 ? "Meta batida." : `Faltaram ${brl0(mm.meta - mm.realizado)}.`}`),
          item("Comissões do mês", brl2(com.ajustada), semMeta ? "Sem ajuste pela meta." : `${brl2(com.bruto)} calculados × ${rotuloAjuste(R, aMes)} pela meta do mês.`),
          item(`Renda extra do ${rotTrimestre(t)}`, pTri.atingimento == null ? "—" : `${pct(pTri.atingimento)} da meta`, ...extraTxt)));
    } else {
      const cpr = mm.realizado > 0 ? com.bruto / mm.realizado : comissaoPorReal();
      const faltaPiso = Math.max(0, mm.meta * (R.piso / 100) - mm.realizado), faltaMes = Math.max(0, mm.meta - mm.realizado);
      const diasRest = Math.max(1, diasUteis(m) - diasUteisPassados(modelo.hoje));
      const com70 = cpr * mm.meta * (R.piso / 100) * (R.piso / 100), com100 = cpr * mm.meta;
      direita = el("div", {}, el("h3", {}, "O que falta até o fim do mês"), el("p", { class: "mt-sub", style: "font-size:13px" }, "Quanto vender, em prêmio, para alcançar cada marco."),
        el("ul", { class: "mt-lista-extra" },
          item(`Piso de ${nome} (${R.piso}%)`, faltaPiso ? `faltam ${brl0(faltaPiso)}` : "garantido",
            ...(faltaPiso ? [`Abaixo de ${R.piso}%, as comissões de ${nome} saem pela metade. Chegando a ${R.piso}%, sobem de ${brl0(com.ajustada)} para cerca de `, el("b", {}, brl0(com70)), "."] : [`As comissões de ${nome} já não caem pela metade.`])),
          item(`Meta de ${nome} (100%)`, faltaMes ? `faltam ${brl0(faltaMes)}` : "batida",
            ...(faltaMes ? ["São ", el("b", {}, brl0(faltaMes / diasRest)), ` por dia útil nos ${diasRest} dias úteis que restam. Batendo os 100%, a comissão do mês fica em cerca de `, el("b", {}, brl0(com100)), "."] : ["Acima de 100%, as comissões passam do valor integral."])),
          item("Renda extra do trimestre", pTri.atingimento == null ? "—" : `${pct(pTri.atingimento)} da meta`, ...extraTxt)));
    }
    return el("div", { class: "mt-ganho" }, esquerda, direita);
  }

  function textoRendaExtra(t, pTri) {
    const ms = mesesDoTrimestre(t), triAberto = ms.includes(H), aT = pTri.atingimento;
    if (aT == null) return ["Sem meta neste trimestre: a renda extra não tem ajuste pela meta."];
    const falta = Math.max(0, pTri.meta - pTri.realizado);
    return [`O valor-base de cada produto (tabela de vendas novas) é multiplicado pela meta geral de prêmio do ${rotTrimestre(t)}${triAberto ? ", hoje em" : ", que fechou em"} ${pct(aT)}${aT < R.piso ? ": abaixo do piso, a renda extra sai pela metade" : ""}. `,
      ...(triAberto && falta ? ["Faltam ", el("b", {}, brl0(falta)), " para os 100% do trimestre."] : [])];
  }

  function listaRendaExtra(t, aberto) {
    const re = modelo.rendaExtra(c, t);
    return re.produtos.map(({ prod, n, base, valor }) => {
      const prox = proximaFaixa(R, prod, n), min = R.minimo[prod];
      const vendas = `${n} ${n === 1 ? "venda nova" : "vendas novas"}`, falta = min - n;
      const dica = n < min ? [`${vendas}. `, aberto ? el("span", {}, falta === 1 ? "Falta " : "Faltam ", el("b", {}, String(falta)), " para começar a receber.") : `Ficou abaixo do mínimo de ${min}.`]
        : aberto && prox ? [`${vendas}. Mais `, el("b", {}, String(prox.faltam)), ` e o valor-base sobe para ${brl0(prox.valor)}.`] : [`${vendas} no trimestre.`];
      return el("li", {}, el("span", { class: "p" }, NOME_PRODUTO[prod], el("span", { class: "mt-selo" }, `valor-base ${brl0(base)}`)), el("span", { class: "v" }, brl2(valor)), el("span", { class: "mt-dica" }, ...dica));
    });
  }

  function ganhoTri(t) {
    const ms = mesesDoTrimestre(t), aberto = ms.includes(H), futuro = ms[0] > H, pTri = modelo.periodo(c, ms);
    const titulo = `${futuro ? "Previsão" : "Pagamentos"} do ${rotTrimestre(t)}${comAno(t * 3, H)}`;
    const direita = el("div", {}, el("h3", {}, "Renda extra por produto"),
      el("p", { class: "mt-sub", style: "font-size:13px" }, `O valor-base vem da tabela de cada produto, pelas vendas novas (Auto a partir de ${R.minimo.auto}; os demais, a partir de ${R.minimo.resid}). Todos são multiplicados pela meta geral do trimestre${pTri.atingimento != null && !futuro ? `: ${pct(pTri.atingimento)}` : ""}. Moto não conta.`),
      el("ul", { class: "mt-lista-extra" }, ...listaRendaExtra(t, aberto || futuro)));
    if (futuro) {
      const cpr = comissaoPorReal(), porMes = ms.map((k) => ({ k, v: cpr * modelo.mes(c, k).meta })), total = porMes.reduce((s, x) => s + x.v, 0);
      return el("div", { class: "mt-ganho" },
        el("div", {}, el("h3", {}, titulo),
          el("p", { class: "mt-efeito" }, "O trimestre ainda não começou. Batendo ", el("b", { style: "font-family:var(--font-body);font-size:15px" }, "100% da meta em cada mês"), ", as comissões ficam em cerca de:"),
          el("div", { class: "mt-total" }, cpr ? brl2(total) : "—"), el("p", { class: "mt-sub" }, "de comissões estimadas no trimestre, sem contar a renda extra"),
          el("div", { class: "mt-partes" }, ...porMes.map(({ k, v }) => el("div", {}, el("span", {}, `Comissões de ${nomeMes(k).toLowerCase()} `, el("small", { class: "mut" }, `· meta de ${brl0(modelo.mes(c, k).meta)}`)), el("b", {}, brl2(v)))),
            el("div", { class: "nota" }, el("span", {}, "Renda extra ", el("small", { class: "mut" }, "· depende das vendas novas · paga no fim do trimestre")), el("b", {}, "a apurar")))),
        direita);
    }
    const porMes = ms.map((k) => ({ k, ...modelo.comissaoDoMes(c, k) }));
    const nova = porMes.reduce((s, x) => s + x.nova, 0), renov = porMes.reduce((s, x) => s + x.renov, 0), ajustada = porMes.reduce((s, x) => s + x.ajustada, 0);
    const re = modelo.rendaExtra(c, t);
    const tit = el("h3", { class: "mt-tit-ating" }, el("span", {}, titulo),
      pTri.atingimento == null ? null : el("span", { class: "g", title: "Atingimento da meta geral de prêmio do trimestre (ajusta a renda extra)" },
        el("small", {}, "Atingimento do trimestre"), el("b", { style: `color:${pTri.atingimento < R.piso ? "var(--bad)" : "var(--ok)"}` }, pct(pTri.atingimento))));
    return el("div", { class: "mt-ganho" },
      el("div", {}, tit,
        el("div", { class: "mt-total" }, brl2(ajustada + re.total)),
        el("p", { class: "mt-sub" }, aberto ? "somando o trimestre: as comissões de cada mês e a renda extra, se os atingimentos ficarem como estão hoje" : "somando o trimestre: as comissões de cada mês e a renda extra (trimestre fechado)"),
        el("div", { class: "mt-partes" },
          linhaP("Comissão de vendas novas no trimestre", brl2(nova)), linhaP("Comissão de renovações no trimestre", brl2(renov)),
          linhaP("Total das comissões", brl2(nova + renov), "subtotal"),
          el("div", { class: "destaque" }, el("span", {}, "Ajuste pela meta de cada mês",
            el("small", {}, ...porMes.flatMap(({ k, atingimento }, i) => [i ? " · " : "", el("span", { style: atingimento != null && atingimento < R.piso ? "color:var(--bad)" : null },
              `${MES_ABREV[k % 12]} ${atingimento == null ? "sem meta" : pct(atingimento)}${atingimento != null && atingimento < R.piso ? " (metade)" : ""}${k === H ? " (em andamento)" : ""}`)]))), el("b", {}, brl2(ajustada))),
          el("div", {}, el("span", {}, "Renda extra ", el("small", { class: "mut" }, `· meta geral do trimestre ${pct(pTri.atingimento)} · paga no fim do trimestre`)), el("b", {}, brl2(re.total))))),
      direita);
  }

  // ---------- Atingimento por categoria ----------
  function blocoCategorias(ks, p, aberto, futuro, ri) {
    const cats = [...new Set([...Object.keys(p.metaCat), ...Object.keys(p.realCat)])].filter(Boolean)
      .sort((a, b) => (p.metaCat[b] || 0) - (p.metaCat[a] || 0) || (p.realCat[b] || 0) - (p.realCat[a] || 0));
    const linhas = cats.map((cat) => {
      const m = p.metaCat[cat] || 0, v = p.realCat[cat] || 0, a = m > 0 ? v / m : null;
      if (futuro) return el("div", { class: "mt-cat" }, el("span", { class: "nome" }, nomeCategoria(cat)), el("div", { class: "mt-barra", role: "img", "aria-label": `${nomeCategoria(cat)}: meta de ${brl0(m)}` }, el("i", { style: "width:0" })), el("span", { class: "pct" }, "—"), el("span", { class: "val" }, `Meta de ${brl0(m)}`));
      const s = a == null ? "" : situacaoRitmo(a, aberto ? ri : 1);
      return el("div", { class: "mt-cat" }, el("span", { class: "nome" }, nomeCategoria(cat)),
        el("div", { class: "mt-barra", role: "img", "aria-label": `${nomeCategoria(cat)}: ${a == null ? "sem meta" : pct(a * 100) + " da meta"}` }, el("i", { class: s, style: `width:${a == null ? 0 : Math.min(100, a * 100)}%` })),
        el("span", { class: "pct" }, a == null ? "—" : pct(a * 100)), el("span", { class: "val" }, m > 0 ? `${brl0(v)} de ${brl0(m)}` : `${brl0(v)} vendidos, sem meta`));
    });
    return el("section", { class: "mt-bloco", "aria-labelledby": "mtCats" }, el("h2", { id: "mtCats" }, "Por produto"),
      el("p", { class: "mt-sub" }, "Quanto você já vendeu da meta de cada categoria no período."), ...(linhas.length ? linhas : [el("p", { class: "mt-vazio" }, "Nada no período.")]));
  }

  // ---------- Renovações ----------
  function blocoRenovacoes(ks, p, aberto, futuro) {
    const pend = p.aRenovar + p.vencidasNoPrazo, partes = [
      ["Renovadas", p.renovadas, "var(--ok)"], ["Viraram venda nova (contam no prêmio)", p.novo, "var(--sky)"],
      [futuro ? "A renovar" : "Pendentes", pend, "var(--line-2)"], ["Não renovadas", p.naoRenovadas, "var(--bad)"]].filter((x) => x[1] > 0);
    const rotP = rotPer(ks);
    const sub = !p.previstas ? `Nenhuma renovação prevista ${rotP}.`
      : futuro ? `${p.previstas} apólices vencem ${rotP}, com prêmio previsto de ${brl0(p.premioPrevisto)}. O período ainda não começou: ` +
          (p.renovadas + p.novo ? `${p.renovadas + p.novo} já ${p.renovadas + p.novo === 1 ? "foi renovada" : "foram renovadas"} antes do vencimento e ${pend} ${pend === 1 ? "está" : "estão"} a renovar.` : "todas estão a renovar.")
        : `${p.previstas} apólices ${aberto ? "vencem" : "venceram"} ${rotP}: ${p.renovadas} renovadas, ${p.novo} viraram venda nova` + (p.naoRenovadas ? `, ${pend} pendentes e ${p.naoRenovadas} não renovadas.` : ` e ${pend} pendentes.`);
    // Lista: no período em andamento, as pendentes deste mês e do próximo; no futuro, as primeiras; no passado, as não renovadas.
    const linhas = modelo.carteira([c]).filter((l) => l.prevista);
    let lista, tit, preset;
    if (futuro) { lista = linhas.filter((l) => ks.includes(l.k) && l.grupo === "A renovar"); tit = `Primeiras renovações ${rotP}`; preset = { de: ks[0], ate: ks[ks.length - 1], grupos: ["A renovar"] }; }
    else if (aberto) { lista = linhas.filter((l) => (l.k === H || l.k === H + 1) && l.grupo === "A renovar"); tit = `Pendentes de ${nomeMes(H).toLowerCase()} e ${nomeMes(H + 1).toLowerCase()}`; preset = { de: H, ate: H + 1, grupos: ["A renovar"] }; }
    else {
      lista = linhas.filter((l) => ks.includes(l.k) && l.grupo !== "Fechado").sort((a, b) => b.premio - a.premio).slice(0, 6);
      // Vencidas ainda dentro da tolerância não "ficaram sem renovação": ainda dá para renovar.
      tit = p.naoRenovadas ? `Ficaram sem renovação ${rotP}` : `Venceram ${rotP} e ainda estão no prazo`;
      preset = { de: ks[0], ate: ks[ks.length - 1], grupos: ["Não renovado", "A renovar"] };
    }
    const total = lista.length;
    lista = lista.sort((a, b) => a.k * 100 + a.dia - (b.k * 100 + b.dia)).slice(0, 6);
    const hojeD = modelo.hoje.getDate();
    return el("section", { class: "mt-bloco", "aria-labelledby": "mtRen" },
      el("h2", { id: "mtRen" }, estado.per === "mes" ? "Renovações do mês" : estado.per === "tri" ? "Renovações do trimestre" : "Renovações do ano"),
      el("p", { class: "mt-sub" }, sub),
      partes.length ? el("div", { class: "mt-funil", role: "img", "aria-label": partes.map((x) => `${x[0]}: ${x[1]}`).join(", ") }, ...partes.map(([, n, cor]) => el("i", { style: `width:${(n / p.previstas) * 100}%;background:${cor}` }))) : null,
      partes.length ? legenda(partes.map(([r, n, cor]) => [cor, `${r}: ${n}`])) : null,
      el("h3", { style: "margin-top:14px" }, tit),
      el("p", { class: "mt-sub", style: "font-size:13px;margin-bottom:6px" }, futuro || aberto ? "Do vencimento mais próximo ao mais distante." : p.naoRenovadas ? "Em ordem de vencimento. Vale tentar recuperar como venda nova." : "Em ordem de vencimento. Ainda dá para renovar dentro do prazo de tolerância."),
      lista.length ? el("ul", { class: "mt-ren" }, ...lista.map((l) => {
        const urg = l.k === H && l.dia >= hojeD && l.dia - hojeD <= 2;
        return el("li", {}, el("div", { class: "mt-dia" + (urg ? " vence" : "") }, el("b", {}, String(l.dia).padStart(2, "0")), el("small", {}, MES_ABREV[l.k % 12])),
          el("div", {}, el("div", { class: "q" }, l.cli || "Cliente sem nome", el("span", { class: "mt-selo" }, l.status)), el("div", { class: "s" }, [l.desc || nomeCategoria(l.cat), l.seg].filter(Boolean).join(" · ") + (urg ? " · vence em até 2 dias" : ""))),
          el("div", { class: "p" }, brl0(l.premio)));
      })) : el("p", { class: "mt-vazio" }, "Nada pendente aqui."),
      total ? el("p", { style: "margin-top:10px" }, el("button", { type: "button", class: "mt-link", onclick: () => { definirFiltroCarteira({ ...preset, cons: c.nome_planilha }); ir("#/carteira"); } }, "Ver todas na Carteira")) : null);
  }
  desenhar(); // depois de todas as funções auxiliares estarem definidas
}

function aviso(titulo, texto, acao) {
  return el("div", { class: "vazio" }, el("h2", {}, titulo), el("p", { class: "mut", style: "max-width:560px" }, texto), acao || null);
}
