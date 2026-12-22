// Acesso a dados. Mesma interface para o Supabase real e para o modo demonstração.
import { CONFIG } from "./config.js?v=1.15.1";

export class ErroApi extends Error {
  constructor(codigo, mensagem) { super(mensagem); this.codigo = codigo; }
}

export async function criarApi() {
  if (CONFIG.DEMO) return (await import("./demo.js?v=1.15.1")).criarApiDemo();
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm");
  return apiSupabase(createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_CHAVE));
}

function apiSupabase(sb) {
  const ok = ({ data, error }, msg = "Não foi possível concluir. Tente de novo.") => {
    if (error) throw new ErroApi(error.code || "erro", error.message?.includes("JWT") ? "Sua sessão expirou. Entre novamente." : msg);
    return data;
  };
  async function funcao(nome, corpo) {
    const { data, error } = await sb.functions.invoke(nome, { body: corpo });
    if (!error) return data;
    let info = null; try { info = await error.context?.json(); } catch { /* sem corpo */ }
    throw new ErroApi(info?.erro || "falha", info?.mensagem || "O servidor não respondeu. Confira a conexão e tente de novo.");
  }

  return {
    demo: false,
    async sessao() { const { data } = await sb.auth.getSession(); return data.session?.user ?? null; },
    async entrar(email, senha) {
      const { error } = await sb.auth.signInWithPassword({ email, password: senha });
      if (error) throw new ErroApi("login", error.message.includes("Invalid") ? "E-mail ou senha incorretos." : "Não foi possível entrar agora.");
    },
    async sair() { await sb.auth.signOut(); },
    async perfil() {
      const u = await this.sessao(); if (!u) return null;
      return ok(await sb.from("perfis").select("*").eq("id", u.id).single());
    },
    async trocarSenha(nova) {
      const { error } = await sb.auth.updateUser({ password: nova });
      if (error) throw new ErroApi("senha", error.message.includes("different") ? "A nova senha precisa ser diferente da atual." : "Não foi possível trocar a senha.");
      ok(await sb.rpc("marcar_senha_trocada"));
    },
    async atualizarPerfil(nome, telefone) { ok(await sb.rpc("atualizar_meu_perfil", { p_nome: nome, p_telefone: telefone })); },
    async config() {
      const linhas = ok(await sb.from("configuracoes").select("chave,valor"));
      return Object.fromEntries(linhas.map((l) => [l.chave, l.valor]));
    },
    async salvarConfig(chave, valor) { ok(await sb.from("configuracoes").upsert({ chave, valor, atualizado_em: new Date().toISOString() })); },

    async extrair(texto, arquivo_nome) { return funcao("extrair", { texto, arquivo_nome }); },

    async listarCotacoes({ busca = "", consultor = "", produto = "" } = {}) {
      let q = sb.from("cotacoes_lista").select("*").order("atualizado_em", { ascending: false }).limit(200);
      if (produto) q = q.eq("produto", produto);
      if (consultor) q = q.eq("consultor_id", consultor);
      if (busca) {
        const b = busca.replace(/[%,()]/g, " ").trim(), placa = b.replace(/[^A-Za-z0-9]/g, ""); // "ABC-1D23" acha "ABC1D23"
        q = q.or(`cliente.ilike.%${b}%,codigo.ilike.%${b}%` + (placa ? `,placa.ilike.%${placa}%` : ""));
      }
      return ok(await q);
    },
    async criarCotacao(campos) { return ok(await sb.from("cotacoes").insert(campos).select("id,codigo,consultor_id").single()); },
    async salvarFonte(cotacao_id, f) {
      return ok(await sb.from("cotacao_fontes").insert({ cotacao_id, arquivo_nome: f.arquivo_nome, texto_mascarado: f.texto, extracao: f.extracao }).select("id").single()).id;
    },
    async salvarVersao(cotacao_id, dados, resumo) { return ok(await sb.rpc("salvar_versao", { p_cotacao: cotacao_id, p_dados: dados, p_resumo: resumo })); },
    async abrirCotacao(id) {
      // Consultas em paralelo; só a última versão vem com os dados completos (as outras servem à lista de versões).
      const [rc, rv, ru, rf] = await Promise.all([
        sb.from("cotacoes_lista").select("*").eq("id", id).single(),
        sb.from("cotacao_versoes").select("numero,criado_em,drive_arquivo_url").eq("cotacao_id", id).order("numero", { ascending: false }),
        sb.from("cotacao_versoes").select("numero,dados").eq("cotacao_id", id).order("numero", { ascending: false }).limit(1).maybeSingle(),
        sb.from("cotacao_fontes").select("id,arquivo_nome,texto_mascarado").eq("cotacao_id", id),
      ]);
      const cot = ok(rc, "Cotação não encontrada."), versoes = ok(rv), ultima = ok(ru), fontes = ok(rf);
      if (versoes[0] && ultima) versoes[0].dados = ultima.dados;
      const dono = ok(await sb.from("perfis").select("nome,telefone,email").eq("id", cot.consultor_id).maybeSingle());
      return { cot, versoes, fontes, dono };
    },
    async versoes(id) {
      return ok(await sb.from("cotacao_versoes").select("numero,criado_em,drive_arquivo_url").eq("cotacao_id", id).order("numero", { ascending: false }));
    },
    async driveStatus() { try { return (await funcao("drive", { acao: "status" })).configurado; } catch { return false; } },
    async driveEnviar(corpo) { return funcao("drive", { acao: "enviar", ...corpo }); },
    async usuarios(acao, corpo = {}) { return funcao("usuarios", { acao, ...corpo }); },
    async registrarLeitura(reg) { ok(await sb.from("leituras").insert(reg)); },
    // ---------- Metas (cópia da planilha "Renovações e Metas"; as regras de acesso filtram o que cada um vê) ----------
    async metasDados({ meses = 24 } = {}) {
      const d = new Date(); d.setMonth(d.getMonth() - meses);
      const desde = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
      // O Supabase devolve até 1.000 linhas por consulta: lê em páginas. A primeira traz o total, e as demais são
      // pedidas todas juntas (antes, uma depois da outra: cada ida ao servidor nos EUA custa 0,35 a 0,8 s).
      const pagina = (tabela, colunas, filtrar, de, contar) =>
        filtrar(sb.from(tabela).select(colunas, contar ? { count: "exact" } : undefined)).order("id").range(de, de + 999);
      const tudo = async (tabela, colunas, filtrar = (q) => q) => {
        const r1 = await pagina(tabela, colunas, filtrar, 0, true), saida = ok(r1);
        if (saida.length < 1000) return saida;
        const n = Math.max(1, Math.ceil((r1.count ?? 0) / 1000));
        const resto = await Promise.all(Array.from({ length: n - 1 }, (_, i) => pagina(tabela, colunas, filtrar, (i + 1) * 1000).then((r) => ok(r))));
        resto.forEach((p) => saida.push(...p));
        // Se a tabela cresceu entre o total e as páginas (ou o total não veio), continua até a primeira página incompleta.
        for (let de = n * 1000, cheia = (resto.at(-1) ?? saida).length === 1000; cheia; de += 1000) {
          const p = ok(await pagina(tabela, colunas, filtrar, de)); saida.push(...p); cheia = p.length === 1000;
        }
        return saida;
      };
      const [parametros, colaboradores, categorias, previstas, lancamentos] = await Promise.all([
        sb.from("metas_parametros").select("*").maybeSingle().then((r) => ok(r)),
        sb.from("metas_colaboradores").select("nome_planilha,produtor,aba,incremento,mes_inicial,perfil_id").then((r) => ok(r)),
        sb.from("metas_categorias").select("categoria,iof,grupo").then((r) => ok(r)),
        tudo("metas_previstas", "id,responsavel,apolice,segurado,categoria,origem,fim_vigencia,mes_meta,premio_pago,principal,mes_lancado,tipo_lancado,premio_lancado,status,premio_realizado,renovacao_contada,seguradora,descricao"),
        tudo("metas_lancamentos", "id,linha,mes,dia,segurado,seguradora,produto,categoria,produtor,premio,pct_comissao,tipo,pct_vendedor,comissao_vendedor,na_conferencia", (q) => q.gte("mes", desde)),
      ]);
      return { parametros: parametros || {}, colaboradores, categorias, previstas, lancamentos };
    },
    async metasSincronizadoEm() { return ok(await sb.from("metas_parametros").select("sincronizado_em").maybeSingle())?.sincronizado_em ?? null; },
    async metasPerfis() { return ok(await sb.from("perfis").select("id,nome,email,papel,ativo").order("nome")); },
    async metasLigar(nome_planilha, perfil_id) {
      // Um usuário fica ligado a uma colaboradora só: desliga de outra antes de ligar.
      if (perfil_id) ok(await sb.from("metas_colaboradores").update({ perfil_id: null }).eq("perfil_id", perfil_id));
      ok(await sb.from("metas_colaboradores").update({ perfil_id: perfil_id || null }).eq("nome_planilha", nome_planilha));
    },
    async leituras(dias = 30) {
      const desde = new Date(Date.now() - dias * 864e5).toISOString();
      return ok(await sb.from("leituras").select("leitor,seguradora,resultado,campos_ok,campos_total,faltaram,criado_em").gte("criado_em", desde).order("criado_em", { ascending: false }).limit(5000));
    },
    async usoIa(dias = 30) {
      const desde = new Date(Date.now() - dias * 864e5).toISOString();
      return ok(await sb.from("uso_ia").select("usuario_id,tokens_entrada,tokens_saida,sucesso,criado_em").gte("criado_em", desde).limit(5000));
    },
  };
}
