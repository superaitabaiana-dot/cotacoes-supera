// Relatórios da Carteira: planilha .xlsx (SheetJS, carregado só quando alguém pede) e PDF no padrão da Supera
// (jsPDF, o mesmo das cotações). Exportam sempre o que está filtrado na tela.
/* global jspdf */
const XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";

function carregarScript(url) {
  return new Promise((ok, falha) => {
    if (window.XLSX) return ok();
    const s = document.createElement("script");
    s.src = url; s.onload = () => ok(); s.onerror = () => falha(new Error("sem conexão com o gerador de planilhas"));
    document.head.append(s);
  });
}

const cabecalho = (gestor) => ["Vencimento/venda", "Cliente", "Apólice", "Produto", "Descrição", "Seguradora", ...(gestor ? ["Consultor"] : []), "Situação", "Grupo", "Prêmio líquido (R$)"];

export async function relatorioXlsx(linhas, info) {
  await carregarScript(XLSX_URL);
  const X = window.XLSX;
  const cab = cabecalho(info.gestor);
  const aoa = [
    ["Supera · Relatório da carteira"], [`Filtros: ${info.filtros}`], [`Gerado em ${info.geradoEm.toLocaleString("pt-BR")}`], [],
    cab, ...linhas.map((l) => [l.venc, l.cli, l.apolice, l.produto, l.desc, l.seg, ...(info.gestor ? [l.cons] : []), l.sit, l.grupo, Math.round(l.premio * 100) / 100]),
  ];
  const ws = X.utils.aoa_to_sheet(aoa);
  const colPremio = cab.length - 1;
  for (let r = 5; r < aoa.length; r++) { const c = ws[X.utils.encode_cell({ r, c: colPremio })]; if (c) c.z = "#,##0.00"; }
  ws["!cols"] = cab.map((h) => ({ wch: Math.max(12, Math.min(40, h.length + 4)) }));
  ws["!cols"][1] = { wch: 34 };
  const resumo = X.utils.aoa_to_sheet([["Grupo", "Itens", "Prêmio líquido (R$)"], ...info.resumo.map((g) => [g.grupo, g.n, Math.round(g.premio * 100) / 100]), [], ["Taxa de renovação (renovadas ÷ previstas)", info.taxa == null ? "-" : `${Math.round(info.taxa)}%`]]);
  resumo["!cols"] = [{ wch: 40 }, { wch: 10 }, { wch: 20 }];
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, "Carteira");
  X.utils.book_append_sheet(wb, resumo, "Resumo");
  return new Blob([X.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

async function imagem(url) {
  const blob = await (await fetch(url)).blob();
  return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
}
const reais = (v) => "R$ " + (v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); // com centavos, como na tela

export async function relatorioPdf(linhas, info) {
  const { jsPDF } = jspdf;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = 297, Hpg = 210, M = 12, MARINHO = [11, 46, 131], CEU = [30, 143, 230], CINZA = [86, 103, 138];
  let logo = null;
  try { logo = await imagem("assets/logo_escuro.png"); } catch { /* segue sem logo */ }

  const topo = () => {
    doc.setFillColor(...MARINHO); doc.rect(0, 0, W, 22, "F");
    if (logo) doc.addImage(logo, "PNG", M, 4, 37, 14);
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(15);
    doc.text("Relatório da carteira", W - M, 11, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    doc.text(`Gerado em ${info.geradoEm.toLocaleDateString("pt-BR")} às ${info.geradoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`, W - M, 17, { align: "right" });
  };
  topo();
  let y = 30;
  doc.setTextColor(...CINZA); doc.setFontSize(9);
  doc.text(doc.splitTextToSize(`Filtros: ${info.filtros}`, W - 2 * M), M, y); y += 7;

  // Resumo: três grupos e a taxa de renovação
  const caixas = [...info.resumo.map((g) => [g.grupo, `${reais(g.premio)}`, `${g.n} ${g.n === 1 ? "item" : "itens"}`]), ["Taxa de renovação", info.taxa == null ? "-" : `${Math.round(info.taxa)}%`, "renovadas ÷ previstas"]];
  const cw = (W - 2 * M - 9) / 4;
  caixas.forEach(([t, v, d], i) => {
    const x = M + i * (cw + 3);
    doc.setDrawColor(214, 225, 240); doc.setFillColor(243, 247, 252); doc.roundedRect(x, y, cw, 17, 2, 2, "FD");
    doc.setTextColor(...CINZA); doc.setFontSize(8); doc.text(t, x + 4, y + 5);
    doc.setTextColor(...MARINHO); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text(v, x + 4, y + 11.5);
    doc.setFont("helvetica", "normal"); doc.setTextColor(...CINZA); doc.setFontSize(7.5); doc.text(d, x + 4, y + 15.3);
  });
  y += 24;

  // Tabela
  const cab = ["Vencimento", "Cliente", "Apólice", "Produto", "Seguradora", ...(info.gestor ? ["Consultor"] : []), "Situação", "Prêmio"];
  const larg = info.gestor ? [22, 62, 28, 34, 30, 28, 36, 23] : [24, 72, 32, 40, 34, 40, 31];
  const xs = []; larg.reduce((x, w) => { xs.push(x); return x + w; }, M);
  const corta = (s, w) => { const t = String(s ?? ""); const l = doc.splitTextToSize(t, w - 2); return l.length > 1 ? l[0].replace(/\s+\S*$/, "") + "..." : t; };
  const cabTabela = () => {
    doc.setFillColor(...MARINHO); doc.rect(M, y - 4.5, W - 2 * M, 7, "F");
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(8.5);
    cab.forEach((h, i) => doc.text(h, i === cab.length - 1 ? xs[i] + larg[i] - 2 : xs[i] + 1.5, y, { align: i === cab.length - 1 ? "right" : "left" }));
    doc.setFont("helvetica", "normal"); y += 6;
  };
  cabTabela();
  linhas.forEach((l, n) => {
    if (y > Hpg - 16) { doc.addPage(); topo(); y = 32; cabTabela(); }
    if (n % 2) { doc.setFillColor(243, 247, 252); doc.rect(M, y - 4, W - 2 * M, 6, "F"); }
    doc.setTextColor(15, 37, 80); doc.setFontSize(8.3);
    const vals = [l.venc, l.cli, l.apolice, l.produto + (l.desc && l.desc.toUpperCase() !== l.produto.toUpperCase() ? ` · ${l.desc}` : ""), l.seg, ...(info.gestor ? [l.cons] : []), l.sit, reais(l.premio)];
    vals.forEach((v, i) => {
      const ultima = i === vals.length - 1;
      doc.text(ultima ? v : corta(v, larg[i]), ultima ? xs[i] + larg[i] - 2 : xs[i] + 1.5, y, { align: ultima ? "right" : "left" });
    });
    y += 6;
  });
  if (!linhas.length) { doc.setTextColor(...CINZA); doc.text("Nenhum item com esses filtros.", M, y + 2); }

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); doc.setFontSize(7.5); doc.setTextColor(...CINZA);
    doc.setDrawColor(...CEU); doc.line(M, Hpg - 9, W - M, Hpg - 9);
    doc.text("Supera Seguros e Planejamento · uso interno", M, Hpg - 5);
    doc.text(`Página ${p} de ${total}`, W - M, Hpg - 5, { align: "right" });
  }
  return doc.output("blob");
}
