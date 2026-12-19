// Aba "Maiores QTD's Rupturas": top 100 de maior estoque de uma loja que estão em ruptura em outra loja.
// Dados vêm da função relatorio_maiores_rupturas (já exclui HORTIFRUTI, ARMARINHO, LOJA e PADARIA PRODUCAO).
import { rpc } from '../api.js?v=20261219b';
import * as ui from '../ui.js?v=20261219b';

const LOJAS = ['LOJA 01 - JERUSALEM', 'LOJA 02 - SANTANA', 'LOJA 03 - FLUMINENSE', 'LOJA 04 - ARACAPÉ'];
const CURTO = ['LOJA 01', 'LOJA 02', 'LOJA 03', 'LOJA 04'];

const fmt = (v) => (v === null || v === undefined ? '—'
  : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }));

function celula(v) {
  if (v === null || v === undefined) return '<span class="rup-nc">não cadastrado</span>';
  if (Number(v) < 0) return `<span class="rup-neg">${fmt(v)}</span>`;
  if (Number(v) === 0) return '<span class="rup-zero">0</span>';
  return `<span class="rup-ok">${fmt(v)}</span>`;
}

// Chamada ao abrir a tela e a cada clique na aba: monta a interface uma vez e recarrega os dados do Supabase.
export async function montar(painel) {
  if (!painel._rup) painel._rup = construir(painel);
  await painel._rup.atualizar();
}

function construir(painel) {
  let listas = {};
  let carregando = false;
  let X = 0;
  let Y = 1;
  const destinos = (x) => [0, 1, 2, 3].filter((i) => i !== x);

  painel.innerHTML = `
    <div class="cartao">
      <div class="cartao-topo"><h2>Maiores QTD's Rupturas</h2>
        <div class="linha-acoes"><span class="sub" id="rup-status" style="margin:0">Carregando…</span>
          <button type="button" class="botao-pequeno" id="rup-atualizar">Atualizar agora</button></div></div>
      <p class="sub">Top 100 produtos de maior estoque na loja de origem que estão em ruptura (estoque zerado ou negativo)
        na loja comparada. Não considera as categorias HORTIFRUTI, ARMARINHO, LOJA e PADARIA PRODUCAO.</p>
      <div class="abas" id="rup-lojas" style="margin-bottom:10px"></div>
      <div class="rup-pilulas" id="rup-comp"></div>
      <div class="rup-kpis" id="rup-kpis"></div>
      <div class="grade grade-2">
        <label class="campo"><span>Buscar</span>
          <input type="search" id="rup-busca" placeholder="Código ou descrição" autocomplete="off"></label>
        <label class="campo"><span>Categoria</span>
          <select id="rup-cat"><option value="">Todas</option></select></label>
        <div class="campo"><span>&nbsp;</span>
          <button type="button" class="botao-pequeno" id="rup-csv">Exportar CSV</button></div>
      </div>
      <div class="tabela-rolagem rup-rolagem"><table>
        <thead id="rup-thead"></thead><tbody id="rup-tbody"></tbody></table></div>
      <p class="sub" style="margin-top:10px">Ruptura = estoque menor ou igual a zero. Estoque negativo indica divergência a conferir.
        Somente produtos ativos cadastrados nas duas lojas.</p>
    </div>`;

  const q = (s) => painel.querySelector(s);
  const atual = () => listas[`${X}-${Y}`] || [];

  function filtrada() {
    const termo = q('#rup-busca').value.trim().toLowerCase();
    const cat = q('#rup-cat').value;
    return atual().map((p, i) => ({ p, rk: i + 1 }))
      .filter(({ p }) => (!cat || p.cat === cat)
        && (!termo || p.sku.toLowerCase().includes(termo) || p.desc.toLowerCase().includes(termo)));
  }

  function desenhar(redefinirFiltros) {
    q('#rup-lojas').innerHTML = LOJAS.map((n, i) =>
      `<button type="button" class="aba ${i === X ? 'aba-ativa' : ''}" data-x="${i}">${n}</button>`).join('');
    q('#rup-comp').innerHTML = destinos(X).map((y) =>
      `<button type="button" class="botao-pequeno rup-pilula ${y === Y ? 'rup-pilula-on' : ''}" data-y="${y}">${CURTO[X]} x ${CURTO[y]}</button>`).join('');

    const L = atual();
    const total = L.reduce((s, p) => s + Number(p.e[X] || 0), 0);
    const neg = L.filter((p) => Number(p.e[Y]) < 0).length;
    q('#rup-kpis').innerHTML = `
      <div class="rup-kpi"><span>Produtos no ranking</span><b>${L.length}</b></div>
      <div class="rup-kpi"><span>Estoque total em ${CURTO[X]}</span><b>${fmt(Math.round(total * 100) / 100)}</b></div>
      <div class="rup-kpi rup-kpi-r"><span>Em ruptura em ${CURTO[Y]}</span><b>${L.length}</b></div>
      <div class="rup-kpi rup-kpi-r"><span>Negativos em ${CURTO[Y]}</span><b>${neg}</b></div>`;

    const sel = q('#rup-cat');
    const catAnterior = sel.value;
    const cats = [...new Set(L.map((p) => p.cat))].sort();
    sel.innerHTML = '<option value="">Todas</option>'
      + cats.map((c) => `<option value="${ui.esc(c)}">${ui.esc(c || 'SEM CATEGORIA')}</option>`).join('');
    if (redefinirFiltros) { q('#rup-busca').value = ''; sel.value = ''; } else if (cats.includes(catAnterior)) { sel.value = catAnterior; }

    const outros = destinos(X).filter((i) => i !== Y);
    q('#rup-thead').innerHTML = `<tr><th>#</th><th>Código</th><th>Descrição</th><th>Categoria</th>
      <th class="num">Estoque ${CURTO[X]}</th><th class="num">Estoque ${CURTO[Y]}</th><th>Situação</th>
      <th class="num">${CURTO[outros[0]]}</th><th class="num">${CURTO[outros[1]]}</th></tr>`;
    desenhar.tabela();
  }

  desenhar.tabela = () => {
    const outros = destinos(X).filter((i) => i !== Y);
    q('#rup-tbody').innerHTML = filtrada().map(({ p, rk }) => `
      <tr><td>${rk}</td><td>${ui.esc(p.sku)}</td><td>${ui.esc(p.desc)}</td><td>${ui.esc(p.cat)}</td>
        <td class="num"><strong>${fmt(p.e[X])}</strong></td><td class="num">${celula(p.e[Y])}</td>
        <td><span class="badge ${Number(p.e[Y]) < 0 ? 'badge-vermelho' : 'badge-amarelo'}">${Number(p.e[Y]) < 0 ? 'Negativo' : 'Zerado'}</span></td>
        <td class="num">${celula(p.e[outros[0]])}</td><td class="num">${celula(p.e[outros[1]])}</td></tr>`).join('')
      || '<tr><td colspan="9">Nenhum produto encontrado.</td></tr>';
  };

  q('#rup-lojas').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-x]');
    if (!b) return;
    X = Number(b.dataset.x);
    Y = destinos(X)[0];
    desenhar(true);
  });
  q('#rup-comp').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-y]');
    if (!b) return;
    Y = Number(b.dataset.y);
    desenhar(true);
  });
  q('#rup-busca').addEventListener('input', () => desenhar.tabela());
  q('#rup-cat').addEventListener('change', () => desenhar.tabela());
  q('#rup-csv').addEventListener('click', () => {
    const cab = ['Rank', 'Codigo', 'Descricao', 'Categoria', `Estoque ${CURTO[X]}`, `Estoque ${CURTO[Y]}`, 'Situacao'];
    const dados = filtrada().map(({ p, rk }) => [rk, p.sku, p.desc, p.cat, p.e[X], p.e[Y],
      Number(p.e[Y]) < 0 ? 'Negativo' : 'Zerado']);
    const csv = [cab, ...dados].map((l) => l.map((c) =>
      `"${String(c ?? '').replace(/"/g, '""').replace(/^(-?\d+)\.(\d+)$/, '$1,$2')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }));
    a.download = `maiores-rupturas_${CURTO[X]}_x_${CURTO[Y]}.csv`.replace(/ /g, '');
    a.click();
  });

  const status = (texto, erro = false) => {
    const el = q('#rup-status');
    el.textContent = texto;
    el.style.color = erro ? 'var(--vermelho)' : '';
  };

  // Busca os dados no Supabase. Se já houver dados na tela, mantém visão, loja e filtros escolhidos.
  async function atualizar() {
    if (carregando) return;
    carregando = true;
    const jaTinha = Object.keys(listas).length > 0;
    status('Atualizando…');
    q('#rup-atualizar').disabled = true;
    try {
      const linhas = await rpc('relatorio_maiores_rupturas');
      const novas = {};
      for (const r of linhas || []) {
        const [x, y, sku, desc, cat, e1, e2, e3, e4] = r;
        (novas[`${x - 1}-${y - 1}`] ||= []).push({ sku, desc, cat, e: [e1, e2, e3, e4] });
      }
      listas = novas;
      desenhar(!jaTinha);
      status(`Atualizado em ${new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })}`);
    } catch (erro) {
      status(jaTinha ? `Falha ao atualizar: ${erro.message} (exibindo dados anteriores)` : `Não foi possível carregar: ${erro.message}`, true);
    } finally {
      carregando = false;
      q('#rup-atualizar').disabled = false;
    }
  }
  q('#rup-atualizar').addEventListener('click', atualizar);

  return { atualizar };
}
