// Carrega a cópia da planilha do Supabase (ou do modo demonstração) e monta o modelo de cálculo.
// Fica guardada na sessão; só recarrega quando a planilha for atualizada de novo (sincronizado_em mudou).
import { montarModelo } from "./calculo.js?v=1.13.8";
import { regrasComAjustes } from "./regras.js?v=1.13.8";

let cache = null; // { usuario, sinc, dados, perfis }

export function limparCacheMetas() { cache = null; }

export async function carregarMetas(api, eu, cfg, { forcar = false } = {}) {
  const sinc = await api.metasSincronizadoEm().catch(() => null);
  if (forcar || !cache || cache.usuario !== eu.id || cache.sinc !== sinc) {
    const [dados, perfis] = await Promise.all([
      api.metasDados(),
      eu.papel === "gestor" ? api.metasPerfis().catch(() => []) : Promise.resolve([]),
    ]);
    cache = { usuario: eu.id, sinc, dados, perfis };
  }
  const { dados, perfis } = cache;
  const modelo = montarModelo(dados, { regras: regrasComAjustes(cfg?.regras_comissao) });
  const minha = modelo.colaboradores.find((c) => c.perfil_id === eu.id) || null;
  return { dados, modelo, minha, perfis, sinc, vazio: !(dados.previstas?.length || dados.lancamentos?.length) };
}
