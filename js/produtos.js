// Cotador por produto (1.14, pedido da Supera em 22/12/2026): o menu "Cotador" abre os seis produtos. Auto é o padrão
// (o mais usado no dia a dia) e já funciona; Empresarial está em implantação; os demais aparecem com "Em breve".
// Desenho validado na prévia planejamento/prototipo-cotador.html.
import { el, repor } from "./util.js?v=1.14.1";

export const PRODUTOS = [
  { id: "auto", nome: "Auto", titulo: "Seguro Auto", curto: "Carro, moto e frota", estado: "pronto" },
  { id: "empresarial", nome: "Empresarial", titulo: "Seguro Empresarial", curto: "Comércio, escritório e indústria", estado: "pronto" },
  { id: "vida", nome: "Vida Individual", titulo: "Seguro de Vida Individual", curto: "Proteção para uma pessoa", estado: "em-breve" },
  { id: "vidaemp", nome: "Vida Empresarial", titulo: "Seguro de Vida Empresarial", curto: "Seguro em grupo para funcionários", estado: "em-breve" },
  { id: "saude", nome: "Plano de Saúde", titulo: "Plano de Saúde", curto: "Planos individuais, por adesão e empresariais", estado: "em-breve" },
  { id: "residencial", nome: "Residencial", titulo: "Seguro Residencial", curto: "Casa ou apartamento", estado: "em-breve" },
];
export const produto = (id) => PRODUTOS.find((p) => p.id === id);
/** Endereço do cotador de cada produto: o Auto continua na lista de cotações de sempre. */
export const rotaProduto = (id) => (id === "auto" ? "#/cotacoes" : `#/cotador/${id}`);

// Ícones de traço, todos na mesma espessura
const TRACOS = {
  auto: '<path d="M5 17h-1a1 1 0 0 1-1-1v-3.5l2-5A2 2 0 0 1 6.9 6h10.2a2 2 0 0 1 1.9 1.5l2 5V16a1 1 0 0 1-1 1h-1"/><path d="M3.5 12.5h17"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/>',
  empresarial: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16"/><path d="M15 10h4a1 1 0 0 1 1 1v10"/><path d="M2 21h20"/><path d="M8 8h3M8 12h3M8 16h3"/>',
  vida: '<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-1a7 7 0 0 1 14 0v1"/>',
  vidaemp: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20v-.5a5.5 5.5 0 0 1 11 0v.5"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5v1"/>',
  saude: '<path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 7.5 2.9C19.5 15.4 12 20 12 20Z"/><path d="M7.5 12h2.5l1.5-2.5 2 5 1.5-2.5h1.5"/>',
  residencial: '<path d="M3 11 12 4l9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-5h4v5"/>',
};
export function icone(id, tamanho = 22) {
  const s = el("span", { class: "ct-svg", "aria-hidden": "true" });
  s.innerHTML = `<svg width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${TRACOS[id]}</svg>`;
  return s;
}
const seloEmBreve = () => el("span", { class: "ct-breve" }, "Em breve");

// ---------- Menu "Cotador" ----------
let painelAberto = null; // { botao, painel }
function fecharMenu(devolverFoco) {
  if (!painelAberto) return;
  const { botao, painel } = painelAberto;
  painel.hidden = true; botao.setAttribute("aria-expanded", "false"); painelAberto = null;
  if (devolverFoco) botao.focus();
}
document.addEventListener("click", (e) => { if (painelAberto && !painelAberto.painel.contains(e.target) && !painelAberto.botao.contains(e.target)) fecharMenu(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && painelAberto) { e.preventDefault(); fecharMenu(true); } });
window.addEventListener("hashchange", () => fecharMenu(false));

/** Botão "Cotador" com o painel dos produtos logo abaixo. `atual`: produto da tela aberta (ou null). */
export function menuCotador(atual) {
  const links = PRODUTOS.map((p) => el("a", { href: rotaProduto(p.id), "data-produto": p.id, "aria-current": p.id === atual ? "page" : null },
    el("span", { class: "ct-ico" }, icone(p.id)),
    el("span", {}, el("b", {}, p.nome, p.estado === "em-breve" ? seloEmBreve() : null), el("small", {}, p.curto))));
  const painel = el("div", { class: "ct-produtos", id: "menuProdutos", hidden: true },
    el("div", { class: "ct-grade" }, ...links),
    el("p", { class: "ct-rodape" }, "Escolha o produto para abrir o cotador dele."));
  const seta = el("span", { class: "ct-seta", "aria-hidden": "true" });
  seta.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
  const botao = el("button", { type: "button", class: "ct-menu", id: "btCotador", "aria-expanded": "false", "aria-controls": "menuProdutos", "aria-current": atual ? "page" : null }, "Cotador", seta);
  const abrir = (foco) => {
    if (painelAberto && painelAberto.painel !== painel) fecharMenu(false);
    // No celular o painel ocupa a largura da tela, logo abaixo do botão.
    painel.style.top = innerWidth <= 620 ? `${Math.round(botao.getBoundingClientRect().bottom + 8)}px` : "";
    painel.hidden = false; botao.setAttribute("aria-expanded", "true"); painelAberto = { botao, painel };
    if (foco) (links.find((a) => a.getAttribute("aria-current")) || links[0]).focus();
  };
  botao.addEventListener("click", () => (painel.hidden ? abrir(false) : fecharMenu(false)));
  botao.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); abrir(true); } });
  painel.addEventListener("keydown", (e) => {
    const i = links.indexOf(document.activeElement), passo = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
    if (passo && i >= 0) { e.preventDefault(); links[Math.min(links.length - 1, Math.max(0, i + (innerWidth <= 620 ? Math.sign(passo) : passo)))].focus(); }
  });
  painel.addEventListener("click", (e) => { if (e.target.closest("a")) fecharMenu(false); });
  return [botao, painel];
}

/** Abas dos produtos no topo de cada cotador (como em Gestão de Metas). */
export function abasProdutos(atual) {
  return el("nav", { class: "ct-abas", "aria-label": "Produtos do cotador" },
    ...PRODUTOS.map((p) => el("a", { href: rotaProduto(p.id), "aria-current": p.id === atual ? "page" : null }, icone(p.id, 18), p.nome)));
}

/** Tela de um produto que ainda não tem cotador: Empresarial (em implantação) e os que chegam em breve. */
export function telaProdutoSemCotador(pagina, trocar, id) {
  const p = produto(id), implantando = p.estado === "implantando";
  trocar(pagina(abasProdutos(id),
    el("div", { class: "topo" }, el("div", { class: "ct-titulo" }, el("span", { class: "ct-ico" }, icone(id, 28)),
      el("div", {}, el("h1", {}, p.titulo), el("p", { class: "sub" }, p.curto)))),
    el("div", { class: "painel ct-vazio" },
      el("span", { class: "ct-ico" }, icone(id, 32)),
      implantando ? el("span", { class: "chip" }, "Em implantação") : seloEmBreve(),
      el("h2", {}, implantando ? "O cotador empresarial está sendo montado" : `O cotador de ${p.nome.toLowerCase()} chega em breve`),
      el("p", {}, implantando
        ? "Ele vai ler os PDFs das seguradoras, comparar as coberturas lado a lado e gerar o documento da Supera, como no Auto."
        : "Enquanto isso, as cotações deste produto continuam sendo feitas como hoje."),
      el("a", { class: "botao", href: rotaProduto("auto") }, "Voltar para o Auto"))));
}
