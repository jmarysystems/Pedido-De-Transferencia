// Aba "Maiores QTD's Rupturas": top 100 de maior estoque de uma loja que estão em ruptura em outra loja.
// Dados vêm da função relatorio_maiores_rupturas (já exclui HORTIFRUTI, ARMARINHO, LOJA e PADARIA PRODUCAO).
import { rpc, sb } from '../api.js?v=20261219e';
import * as ui from '../ui.js?v=20261219e';

const LOJAS = ['LOJA 01 - JERUSALEM', 'LOJA 02 - SANTANA', 'LOJA 03 - FLUMINENSE', 'LOJA 04 - ARACAPÉ'];
const CURTO = ['LOJA 01', 'LOJA 02', 'LOJA 03', 'LOJA 04'];

// Publicação do relatório externo (mesmo repositório temporário usado pelo sistema Produtos-Por-Estabelecimento).
const REPO_TEMP = 'jmarysystems/temporario';
const URL_TEMP = 'https://www.jmarysystems.com.br/temporario';
const EXCLUIDAS = 'HORTIFRUTI, ARMARINHO, LOJA e PADARIA PRODUCAO';

function base64UTF8(texto) {
  const bytes = new TextEncoder().encode(texto);
  let binario = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binario += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return btoa(binario);
}

function carimboData() {
  const d = new Date();
  const dois = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${dois(d.getMonth() + 1)}${dois(d.getDate())}-${dois(d.getHours())}${dois(d.getMinutes())}${dois(d.getSeconds())}`;
}

async function publicarTemporario(html, prefixo) {
  const { data, error } = await sb.from('config_publicacao').select('github_token').eq('id', 1).maybeSingle();
  if (error || !data || !data.github_token) {
    throw new Error('Sem permissão ou token de publicação não configurado.');
  }
  const nome = `${prefixo}-${carimboData()}.html`;
  const resposta = await fetch(`https://api.github.com/repos/${REPO_TEMP}/contents/${nome}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${data.github_token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: `Relatório ${nome}`, content: base64UTF8(html) }),
  });
  if (!resposta.ok) {
    const erroGit = await resposta.json().catch(() => ({}));
    throw new Error(erroGit.message || `GitHub ${resposta.status}`);
  }
  return `${URL_TEMP}/${nome}`;
}

async function esperarPublicacao(url) {
  const limite = Date.now() + 180000;
  while (Date.now() < limite) {
    try {
      const r = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
      if (r.ok) return true;
    } catch (e) { /* ainda publicando */ }
    await new Promise((ok) => { setTimeout(ok, 5000); });
  }
  return false;
}

const fmt = (v) => (v === null || v === undefined ? '—'
  : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }));

function celula(v) {
  if (v === null || v === undefined) return '<span class="rup-nc">não cadastrado</span>';
  if (Number(v) < 0) return `<span class="rup-neg">${fmt(v)}</span>`;
  if (Number(v) === 0) return '<span class="rup-zero">0</span>';
  return `<span class="rup-ok">${fmt(v)}</span>`;
}

const CFG_MAIORES = {
  rpc: 'relatorio_maiores_rupturas',
  titulo: "Maiores QTD's Rupturas",
  intro: 'Top 100 produtos de maior estoque na loja de origem que estão em ruptura (estoque zerado ou negativo) na loja comparada.',
  prefixo: 'maiores-rupturas',
  tituloExterno: 'Maiores Estoques x Ruptura nas Outras Lojas',
  subExterno: 'Top 100 produtos com maior estoque na loja de origem que estão em ruptura na loja comparada',
};

const CFG_CURVA_A = {
  rpc: 'relatorio_rupturas_curva_a',
  titulo: 'Rupturas Curva A',
  intro: 'Top 100 produtos da Curva A de maior estoque na loja de origem que estão em ruptura (estoque zerado ou negativo) na loja comparada.',
  prefixo: 'rupturas-curva-a',
  tituloExterno: 'Rupturas Curva A nas Outras Lojas',
  subExterno: 'Top 100 produtos da Curva A com maior estoque na loja de origem que estão em ruptura na loja comparada',
};

// Chamada ao abrir a tela e a cada clique na aba: monta a interface uma vez e recarrega os dados do Supabase.
export async function montar(painel) {
  if (!painel._rup) painel._rup = construir(painel, CFG_MAIORES);
  await painel._rup.atualizar();
}

export async function montarCurvaA(painel) {
  if (!painel._rup) painel._rup = construir(painel, CFG_CURVA_A);
  await painel._rup.atualizar();
}

function construir(painel, cfg) {
  let listas = {};
  let linhasBrutas = [];
  let carregando = false;
  let X = 0;
  let Y = 1;
  const destinos = (x) => [0, 1, 2, 3].filter((i) => i !== x);

  painel.innerHTML = `
    <div class="cartao">
      <div class="cartao-topo"><h2>${cfg.titulo}</h2>
        <div class="linha-acoes"><span class="sub" id="rup-status" style="margin:0">Carregando…</span>
          <button type="button" class="botao-pequeno" id="rup-atualizar">Atualizar agora</button>
          <button type="button" class="botao-pequeno" id="rup-externo">Gerar Externo</button></div></div>
      <p class="sub">${cfg.intro} Não considera as categorias ${EXCLUIDAS}.</p>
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
    a.download = `${cfg.prefixo}_${CURTO[X]}_x_${CURTO[Y]}.csv`.replace(/ /g, '');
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
      const linhas = await rpc(cfg.rpc);
      const novas = {};
      for (const r of linhas || []) {
        const [x, y, sku, desc, cat, e1, e2, e3, e4] = r;
        (novas[`${x - 1}-${y - 1}`] ||= []).push({ sku, desc, cat, e: [e1, e2, e3, e4] });
      }
      listas = novas;
      linhasBrutas = linhas || [];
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

  // Gera um HTML independente com os dados atuais, publica no GitHub (temporario) e abre o link.
  q('#rup-externo').addEventListener('click', async () => {
    if (!linhasBrutas.length) { status('Aguarde o carregamento do relatório.', true); return; }
    const botao = q('#rup-externo');
    const aba = window.open('about:blank', '_blank');
    if (aba) aba.document.write('<p style="font-family:system-ui;padding:24px">Gerando relatório externo…</p>');
    botao.disabled = true;
    try {
      status('Gerando relatório externo…');
      const modelo = await (await fetch(new URL('assets/views/rupturas-externo.html', location.href).href + `?v=${Date.now()}`)).text();
      const gerado = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      const html = modelo
        .replace('__DADOS__', () => JSON.stringify(linhasBrutas))
        .replace('__GERADO__', () => gerado)
        .replace('__EXCLUIDAS__', () => EXCLUIDAS)
        .replace(/__TITULO__/g, () => cfg.tituloExterno)
        .replace('__SUBTITULO__', () => cfg.subExterno);
      status('Publicando no GitHub…');
      const url = await publicarTemporario(html, cfg.prefixo);
      status('Aguardando o link ficar disponível…');
      const ok = await esperarPublicacao(url);
      if (aba) aba.location.href = url;
      status(ok ? `Relatório externo gerado: ${url}` : `Publicado, mas o link ainda está atualizando: ${url}`);
    } catch (erro) {
      if (aba) aba.close();
      status(`Não foi possível gerar o externo: ${erro.message}`, true);
    } finally {
      botao.disabled = false;
    }
  });

  return { atualizar };
}
