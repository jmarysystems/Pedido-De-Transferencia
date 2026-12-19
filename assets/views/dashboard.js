// Dashboard dos pedidos de transferência.
import { sb, listar } from '../api.js?v=20261219e';
import * as ui from '../ui.js?v=20261219e';

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function barra(valor, maximo) {
  const pct = maximo > 0 ? Math.max(2, Math.round((valor / maximo) * 100)) : 0;
  return `<div class="barra"><div style="width:${pct}%"></div></div>`;
}

export async function render(raiz, ctx) {
  ctx.setTitulo('Dashboard');

  const pedidos = await listar('transferencias_geradas', {
    select: '*, transferencia_itens(sku, valor_total)',
  });
  const recebido = (p) => p.recebido === true || p.recebimento === 'total' || p.status === 'recebido';
  const agrupar = (chave) => {
    const mapa = new Map();
    for (const p of pedidos) {
      const nome = chave(p) || 'Sem estabelecimento';
      const g = mapa.get(nome) || { nome, pedidos: 0, recebidos: 0, valor: 0 };
      g.pedidos += 1; if (recebido(p)) g.recebidos += 1; g.valor += Number(p.valor_total || 0);
      mapa.set(nome, g);
    }
    return [...mapa.values()].map((g) => ({ ...g, percentual: g.pedidos ? (g.recebidos / g.pedidos) * 100 : 0 }))
      .sort((a, b) => b.pedidos - a.pedidos);
  };
  const LOJAS = {
    'b7a4f02e-581b-4e60-9beb-917b9cf7f94c': 'LOJA 01 - JERUSALEM',
    'd51d158a-d7c3-4212-a151-95162e36db43': 'LOJA 02 - SANTANA',
    '42ad3c3e-ea4b-4eaa-8a46-86caa79e5a0f': 'LOJA 03 - FLUMINENSE',
    'e7b34df9-e875-416b-af68-3d63ef3302f2': 'LOJA 04 - ARACAPÉ',
  };
  const est = agrupar((p) => LOJAS[p.loja_id]);
  const forn = agrupar((p) => LOJAS[p.loja_fornecedora_id]);
  const skus = [...new Set(pedidos.flatMap((p) => (p.transferencia_itens || []).map((i) => String(i.sku))))];
  const catPorSku = new Map();
  for (let i = 0; i < skus.length; i += 100) {
    const { data } = await sb.from('produtos').select('sku, arm_categorias(descricao)').in('sku', skus.slice(i, i + 100));
    for (const pr of data || []) catPorSku.set(String(pr.sku), (pr.arm_categorias && pr.arm_categorias.descricao) || 'Sem categoria');
  }
  const catMapa = new Map();
  for (const p of pedidos) for (const item of p.transferencia_itens || []) {
    const nome = catPorSku.get(String(item.sku)) || 'Sem categoria';
    const g = catMapa.get(nome) || { nome, pedidosSet: new Set(), itens: 0, valor: 0 };
    g.pedidosSet.add(p.id); g.itens += 1; g.valor += Number(item.valor_total || 0);
    catMapa.set(nome, g);
  }
  const cat = [...catMapa.values()].map((g) => ({ nome: g.nome, pedidos: g.pedidosSet.size, itens: g.itens, valor: g.valor }))
    .sort((a, b) => b.itens - a.itens);
  const totais = {
    pedidos: pedidos.length,
    recebidos: pedidos.filter(recebido).length,
    valor: pedidos.reduce((soma, p) => soma + Number(p.valor_total || 0), 0),
  };
  totais.percentual = totais.pedidos ? (totais.recebidos / totais.pedidos) * 100 : 0;

  const maxEst = Math.max(...est.map((x) => x.pedidos), 1);
  const maxForn = Math.max(...forn.map((x) => x.pedidos), 1);
  const maxCat = Math.max(...cat.map((x) => x.itens), 1);

  raiz.innerHTML = `
    <div class="kpis">
      <div class="kpi">
        <div class="rotulo">Pedidos realizados</div>
        <div class="valor">${ui.num(totais.pedidos)}</div>
        <div class="detalhe">pedidos de transferência gerados</div>
      </div>
      <div class="kpi">
        <div class="rotulo">Pedidos recebidos</div>
        <div class="valor">${ui.num(totais.recebidos)}</div>
        <div class="detalhe">marcados como recebidos</div>
      </div>
      <div class="kpi">
        <div class="rotulo">% recebidos</div>
        <div class="valor" style="color:var(--verde)">${ui.pct(totais.percentual)}</div>
        <div class="detalhe">recebidos ÷ realizados</div>
      </div>
      <div class="kpi">
        <div class="rotulo">Valor total</div>
        <div class="valor">${brl(totais.valor)}</div>
        <div class="detalhe">soma dos pedidos</div>
      </div>
    </div>

    <div class="cartao">
      <h2>Resultado por Empresa Solicitante</h2>
      ${est.length ? `<div class="tabela-rolagem"><table>
        <thead><tr><th>Empresa Solicitante</th><th class="num">Pedidos</th>
          <th class="num">Recebidos</th><th class="num">%</th><th class="num">Valor</th><th></th></tr></thead>
        <tbody>
          ${est.map((x) => `<tr>
            <td>${ui.esc(x.nome)}</td>
            <td class="num">${ui.num(x.pedidos)}</td>
            <td class="num">${ui.num(x.recebidos)}</td>
            <td class="num">${ui.pct(x.percentual)}</td>
            <td class="num">${brl(x.valor)}</td>
            <td style="width:170px">${barra(x.pedidos, maxEst)}</td>
          </tr>`).join('')}
        </tbody>
        <tfoot><tr>
          <th>Total</th><th class="num">${ui.num(totais.pedidos)}</th>
          <th class="num">${ui.num(totais.recebidos)}</th>
          <th class="num">${ui.pct(totais.percentual)}</th>
          <th class="num">${brl(totais.valor)}</th><th></th>
        </tr></tfoot>
      </table></div>` : ui.vazio('Nenhum pedido registrado ainda.')}
    </div>

    <div class="cartao">
      <h2>Resultado por Empresa Fornecedora</h2>
      ${forn.length ? `<div class="tabela-rolagem"><table>
        <thead><tr><th>Empresa Fornecedora</th><th class="num">Pedidos</th>
          <th class="num">Recebidos</th><th class="num">%</th><th class="num">Valor</th><th></th></tr></thead>
        <tbody>
          ${forn.map((x) => `<tr>
            <td>${ui.esc(x.nome)}</td>
            <td class="num">${ui.num(x.pedidos)}</td>
            <td class="num">${ui.num(x.recebidos)}</td>
            <td class="num">${ui.pct(x.percentual)}</td>
            <td class="num">${brl(x.valor)}</td>
            <td style="width:170px">${barra(x.pedidos, maxForn)}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : ui.vazio('Nenhum pedido registrado ainda.')}
    </div>

    <div class="cartao">
      <h2>Resultado por categoria</h2>
      ${cat.length ? `<div class="tabela-rolagem"><table>
        <thead><tr><th>Categoria</th><th class="num">Pedidos</th>
          <th class="num">Itens</th><th class="num">Valor</th><th></th></tr></thead>
        <tbody>
          ${cat.map((x) => `<tr>
            <td>${ui.esc(x.nome)}</td>
            <td class="num">${ui.num(x.pedidos)}</td>
            <td class="num">${ui.num(x.itens)}</td>
            <td class="num">${brl(x.valor)}</td>
            <td style="width:170px">${barra(x.itens, maxCat)}</td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : ui.vazio('Nenhum item de pedido ainda.')}
    </div>`;
}
