// Carrega a cópia da planilha do Supabase (ou do modo demonstração) e monta o modelo de cálculo.
//
// Para as trocas de tela serem imediatas (pedido da Supera em 14/12/2026):
// - os dados ficam guardados na memória da aba (nunca no disco do computador) e as telas abrem na hora com eles;
// - a conferência "a planilha mudou?" (sincronizado_em) roda em segundo plano, no máximo a cada 20 s; se mudou,
//   os dados são lidos de novo e o evento "metas-atualizadas" avisa a tela aberta para se redesenhar;
// - o modelo de cálculo é montado uma vez por versão dos dados (e por dia e regras), não a cada troca de tela;
// - um pedido em andamento é reaproveitado (a carga antecipada depois do login e a tela não buscam duas vezes).
import { montarModelo } from "./calculo.js?v=1.13.10";
import { regrasComAjustes } from "./regras.js?v=1.13.10";

const INTERVALO_CONFERENCIA = 20000;
let cache = null;       // { usuario, sinc, dados, perfis, modelo, chaveModelo, conferidoEm }
let emAndamento = null; // { usuario, promessa } da carga completa em curso
let conferindo = null;  // promessa da conferência em segundo plano

export function limparCacheMetas() { cache = null; emAndamento = null; conferindo = null; }

async function buscar(api, eu) {
  const [sinc, dados, perfis] = await Promise.all([
    api.metasSincronizadoEm().catch(() => null),
    api.metasDados(),
    eu.papel === "gestor" ? api.metasPerfis().catch(() => []) : Promise.resolve([]),
  ]);
  return { usuario: eu.id, sinc, dados, perfis, modelo: null, chaveModelo: null, conferidoEm: Date.now() };
}

function carregarTudo(api, eu) {
  if (emAndamento?.usuario === eu.id) return emAndamento.promessa;
  const promessa = buscar(api, eu).then((c) => { if (emAndamento?.promessa === promessa) cache = c; return c; })
    .finally(() => { if (emAndamento?.promessa === promessa) emAndamento = null; });
  emAndamento = { usuario: eu.id, promessa };
  return promessa;
}

function resultado(c, eu, cfg) {
  const hoje = new Date(), chave = `${hoje.toDateString()}|${JSON.stringify(cfg?.regras_comissao ?? null)}`;
  if (!c.modelo || c.chaveModelo !== chave) { c.modelo = montarModelo(c.dados, { regras: regrasComAjustes(cfg?.regras_comissao) }); c.chaveModelo = chave; }
  const { dados, perfis, modelo, sinc } = c;
  const minha = modelo.colaboradores.find((x) => x.perfil_id === eu.id) || null;
  return { dados, modelo, minha, perfis, sinc, vazio: !(dados.previstas?.length || dados.lancamentos?.length) };
}

/** Confere em segundo plano se a planilha foi atualizada; se foi, relê os dados e avisa a tela aberta. */
function conferirEmSegundoPlano(api, eu) {
  if (conferindo || !cache || Date.now() - cache.conferidoEm < INTERVALO_CONFERENCIA) return;
  const alvo = cache;
  conferindo = (async () => {
    try {
      const sinc = await api.metasSincronizadoEm();
      alvo.conferidoEm = Date.now();
      if (sinc === alvo.sinc || cache !== alvo) return;
      emAndamento = null;
      await carregarTudo(api, eu);
      if (cache && cache !== alvo) window.dispatchEvent(new CustomEvent("metas-atualizadas"));
    } catch { /* sem rede agora: tenta de novo na próxima troca de tela */ }
    finally { conferindo = null; }
  })();
}

export async function carregarMetas(api, eu, cfg, { forcar = false } = {}) {
  let c = cache;
  if (forcar || !c || c.usuario !== eu.id) {
    if (forcar) { cache = null; emAndamento = null; }
    c = await carregarTudo(api, eu);
  } else conferirEmSegundoPlano(api, eu);
  return resultado(c, eu, cfg);
}

/** Carga antecipada (logo depois do login): busca os dados sem segurar nenhuma tela. Erros ficam para a tela tratar. */
export function antecipar(api, eu) {
  if (cache?.usuario === eu.id) return;
  carregarTudo(api, eu).catch(() => {});
}
