// Modo demonstração: uma "cópia da planilha" inventada, no mesmo formato das tabelas metas_* do Supabase.
// Sempre igual (gerador com semente fixa) e com datas relativas a hoje: as metas cobrem 5 meses passados, o atual e 6 futuros.
// Todos os nomes são fictícios ("… Exemplo …").

export function gerarMetasDemo(hojeData = new Date(), perfilConsultor = "u-consultor") {
  let s = 20261210;
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(r() * a.length)];
  const entre = (a, b) => a + r() * (b - a);
  const dois = (n) => String(n).padStart(2, "0");
  const mesTxt = (k) => `${Math.floor(k / 12)}-${dois((k % 12) + 1)}-01`;
  const dataTxt = (k, d) => `${Math.floor(k / 12)}-${dois((k % 12) + 1)}-${dois(d)}`;
  const H = hojeData.getFullYear() * 12 + hojeData.getMonth(), hojeDia = hojeData.getDate();
  const inicio = H - 5; // metas de 12 meses: 5 já passaram, o mês atual e 6 pela frente

  const categorias = [
    { categoria: "AUTO", iof: 0.0738, grupo: "AUTO/FROTA" }, { categoria: "FROTA", iof: 0.0738, grupo: "AUTO/FROTA" },
    { categoria: "RESIDENCIAL", iof: 0.0738, grupo: "RESIDENCIAL" }, { categoria: "EMPRESARIAL", iof: 0.0738, grupo: "EMPRESARIAL" },
    { categoria: "VIDA INDIVIDUAL", iof: 0.0038, grupo: "VIDA" }, { categoria: "SAÚDE", iof: 0.0238, grupo: "SAÚDE" },
  ];
  const iof = Object.fromEntries(categorias.map((c) => [c.categoria, c.iof]));
  const colaboradores = [
    { nome_planilha: "ANA PAULA EXEMPLO", produtor: "ANA PAULA", aba: "Ana Paula", perfil_id: perfilConsultor, volume: 34 },
    { nome_planilha: "BRUNO EXEMPLO", produtor: "BRUNO", aba: "Bruno", perfil_id: null, volume: 26 },
    { nome_planilha: "CARLA EXEMPLO", produtor: "CARLA", aba: "Carla", perfil_id: null, volume: 22 },
    { nome_planilha: "DIEGO EXEMPLO", produtor: "DIEGO", aba: "Diego", perfil_id: null, volume: 16 },
    { nome_planilha: "ELISA EXEMPLO", produtor: "ELISA", aba: "Elisa", perfil_id: null, volume: 19 },
  ].map((c) => ({ ...c, incremento: 0.1, mes_inicial: mesTxt(inicio) }));
  const NOMES = ["Ana", "Bruno", "Carla", "Diego", "Elisa", "Fábio", "Gabriela", "Hugo", "Isabela", "João", "Karina", "Lucas", "Mariana", "Nelson", "Olívia", "Pedro", "Renata", "Rafael", "Sabrina", "Tiago", "Vinícius", "Yasmin"];
  const SOBR = ["Silva", "Souza", "Santos", "Oliveira", "Lima", "Costa", "Rocha", "Alves", "Melo", "Dias", "Reis", "Nunes", "Prado", "Cruz", "Pires"];
  const PESOS = [["AUTO", 62], ["FROTA", 4], ["RESIDENCIAL", 13], ["EMPRESARIAL", 7], ["VIDA INDIVIDUAL", 9], ["SAÚDE", 5]];
  const pesado = () => { let v = r() * 100; for (const [n, p] of PESOS) { if ((v -= p) < 0) return n; } return "AUTO"; };
  const MODELOS = ["FIAT ARGO", "VW NIVUS", "TOYOTA HILUX", "CHEVROLET ONIX", "HYUNDAI HB20", "JEEP COMPASS", "TOYOTA COROLLA", "FIAT TORO", "RENAULT KWID", "VW T-CROSS"];
  const SEGS = { AUTO: ["PORTO SEGURO", "ALLIANZ", "HDI", "TOKIO MARINE", "YELUM", "MAPFRE", "BRADESCO"], FROTA: ["PORTO SEGURO", "HDI"], RESIDENCIAL: ["PORTO SEGURO", "ITAÚ", "TOKIO MARINE"], EMPRESARIAL: ["TOKIO MARINE", "ALLIANZ"], "VIDA INDIVIDUAL": ["ICATU", "MAG"], "SAÚDE": ["UNIMED", "SULAMÉRICA"] };
  const PREMIO = { AUTO: [1300, 4800], FROTA: [9000, 22000], RESIDENCIAL: [450, 1300], EMPRESARIAL: [1500, 6000], "VIDA INDIVIDUAL": [600, 2200], "SAÚDE": [3000, 9000] };
  const PRODUTO = { AUTO: "AUTO", FROTA: "FROTA", RESIDENCIAL: "RESIDENCIAL", EMPRESARIAL: "EMPRESARIAL", "VIDA INDIVIDUAL": "VIDA", "SAÚDE": "SAUDE" };
  const PCT = { AUTO: [0.15, 0.25], MOTO: [0.25, 0.25], FROTA: [0.15, 0.2], RESIDENCIAL: [0.3, 0.35], EMPRESARIAL: [0.25, 0.3], VIDA: [0.3, 0.35], SAUDE: [0.1, 0.1] };
  const VEND = { nova: { AUTO: 0.06, MOTO: 0.07, FROTA: 0.05, RESIDENCIAL: 0.15, EMPRESARIAL: 0.15, VIDA: 0.5, SAUDE: 0.3 }, renov: { AUTO: 0.04, MOTO: 0.05, FROTA: 0.04, RESIDENCIAL: 0.08, EMPRESARIAL: 0.1, VIDA: 0.5, SAUDE: 0.3 } };

  const previstas = [], lancamentos = [];
  let linha = 2;
  const lancar = (c, k, dia, produto, categoria, premio, tipo, na_conferencia, segurado, seguradora) => {
    const [a, b] = PCT[produto] || [0.2, 0.2], pct = Math.round(entre(a, b) * 100) / 100, pv = VEND[tipo === "NOVO" ? "nova" : "renov"][produto] ?? 0.05;
    lancamentos.push({ id: linha, linha: linha++, mes: mesTxt(k), dia, segurado, seguradora, produto, categoria, produtor: c.produtor, premio: Math.round(premio * 100) / 100,
      pct_comissao: pct, tipo, pct_vendedor: pv, comissao_vendedor: Math.round(premio * pct * pv * 100) / 100, na_conferencia });
  };
  const cliente = () => `${pick(NOMES)} Exemplo ${pick(SOBR)}`;

  for (const c of colaboradores) {
    // Histórico: os 12 meses antes do início das metas (vendas lançadas, sem lista de renovações)
    for (let k = inicio - 12; k < inicio; k++) {
      const n = Math.round(c.volume * entre(0.8, 1.1));
      for (let i = 0; i < n; i++) {
        const cat = pesado(), [a, b] = PREMIO[cat], moto = cat === "AUTO" && r() < 0.18, tipo = r() < 0.2 ? "NOVO" : "RENOVAÇÃO";
        lancar(c, k, 1 + Math.floor(r() * 28), moto ? "MOTO" : PRODUTO[cat], cat, moto ? entre(500, 1100) : entre(a, b), tipo, null, cliente(), pick(SEGS[cat]));
      }
    }
    // Período das metas: renovações previstas e o que foi lançado
    for (let k = inicio; k < inicio + 12; k++) {
      const n = Math.round(c.volume * entre(0.85, 1.15));
      for (let i = 0; i < n; i++) {
        const cat = pesado(), [a, b] = PREMIO[cat], dia = 1 + Math.floor(r() * 28), pago = entre(a, b) * (1 + iof[cat]), x = r();
        const passou = k < H || (k === H && dia < hojeDia);
        let status = "Pendente";
        if (passou) status = x < 0.74 ? "Renovada" : x < 0.8 ? "Novo (só meta)" : x < 0.83 ? "Pendente (cliente lançado em outro mês)" : "Pendente";
        else if (k <= H + 1 && x < 0.12) status = "Renovada"; // renovação antecipada
        const segurado = cliente(), seguradora = pick(SEGS[cat]);
        const liquido = pago / (1 + iof[cat]), realizado = status === "Renovada" || status.startsWith("Novo") ? liquido * entre(0.92, 1.12) : 0;
        previstas.push({ id: previstas.length + 1, responsavel: c.nome_planilha, apolice: String(100000 + Math.floor(r() * 899999)), segurado, categoria: cat, origem: "Renovações",
          fim_vigencia: dataTxt(k, dia), mes_meta: mesTxt(k), premio_pago: Math.round(pago * 100) / 100, principal: true,
          mes_lancado: realizado ? mesTxt(k) : null, tipo_lancado: status === "Renovada" ? "RENOVAÇÃO" : status.startsWith("Novo") ? "NOVO" : "",
          premio_lancado: Math.round(realizado * 100) / 100, status, premio_realizado: Math.round(realizado * 100) / 100, renovacao_contada: status === "Renovada" ? 1 : 0,
          seguradora, descricao: cat === "AUTO" ? pick(MODELOS) : "" });
        if (realizado) lancar(c, k, Math.min(28, dia), PRODUTO[cat], cat, realizado, status === "Renovada" ? "RENOVAÇÃO" : "NOVO", true, segurado, seguradora);
        if (status.startsWith("Pendente (cliente")) lancar(c, Math.max(inicio, k - 2), 10, PRODUTO[cat], cat, liquido, "RENOVAÇÃO", false, segurado, seguradora);
      }
      // Vendas fora da lista (seguros novos) nos meses que já passaram
      if (k <= H) {
        const n2 = Math.round((c.volume / 5) * entre(0.6, 1.4) * (k === H ? hojeDia / 30 : 1));
        for (let i = 0; i < n2; i++) {
          const cat = pesado(), [a, b] = PREMIO[cat], moto = cat === "AUTO" && r() < 0.2;
          lancar(c, k, 1 + Math.floor(r() * (k === H ? Math.max(1, hojeDia - 1) : 28)), moto ? "MOTO" : PRODUTO[cat], cat, moto ? entre(500, 1100) : entre(a, b), "NOVO", false, cliente(), pick(SEGS[cat]));
        }
      }
    }
  }
  const resumo = [["RESUMO", "Previstas"], ...colaboradores.map((c) => [c.nome_planilha, String(previstas.filter((p) => p.responsavel === c.nome_planilha).length)])];
  const parametros = { mes_inicial: mesTxt(inicio), tolerancia: 1, ultimo_mes: mesTxt(H), sincronizado_em: new Date(hojeData.getTime() - 2 * 3600e3).toISOString(),
    contagens: { colaboradores: colaboradores.length, categorias: categorias.length, previstas: previstas.length, lancamentos: lancamentos.length }, resumo_planilha: resumo };
  return { parametros, categorias, colaboradores: colaboradores.map(({ volume, ...c }) => c), previstas, lancamentos };
}
