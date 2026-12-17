// Pedidos de transferência: lista, busca, itens, recebimento/NF, edição, exclusão e impressão.
import { sb, listar, criar, atualizar, excluir } from '../api.js?v=20261217b';
import * as ui from '../ui.js?v=20261217b';

const BADGE = {
  gerado: 'Gerado', enviado: 'Enviado', recebido: 'Recebido', cancelado: 'Cancelado',
};

const SITUACOES = ['gerado', 'enviado', 'recebido', 'cancelado'];

const RECEBIMENTOS = [
  { valor: 'total', rotulo: 'Recebido total' },
  { valor: 'parcial', rotulo: 'Recebido parcial' },
  { valor: 'nao', rotulo: 'Não recebido' },
];

const rotuloRecebimento = (v) =>
  ({ total: 'recebido total', parcial: 'recebido parcial' }[v] || 'não recebido');

const badgeRecebimento = (v) =>
  v === 'total' ? 'badge-ok' : (v === 'parcial' ? 'badge-alerta' : 'badge-neutro');

const LOJAS = [
  { valor: 'b7a4f02e-581b-4e60-9beb-917b9cf7f94c', rotulo: 'LOJA 01 - JERUSALEM' },
  { valor: 'd51d158a-d7c3-4212-a151-95162e36db43', rotulo: 'LOJA 02 - SANTANA' },
  { valor: '42ad3c3e-ea4b-4eaa-8a46-86caa79e5a0f', rotulo: 'LOJA 03 - FLUMINENSE' },
  { valor: 'e7b34df9-e875-416b-af68-3d63ef3302f2', rotulo: 'LOJA 04 - ARACAPÉ' },
];
const nomeLoja = (id) => (LOJAS.find((l) => l.valor === id) || {}).rotulo || '';

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v) => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

export async function render(raiz, ctx) {
  ctx.setTitulo('Pedido de Transferência');

  const podeEditar = ctx.pode('pedido', 'editar');
  const podeExcluir = ctx.pode('pedido', 'excluir');

  const pedidos = await listar('transferencias_geradas', {
    select: '*, fornecedores(codigo_fornecedor, razao_social, nome_fantasia, cnpj_cpf), transferencia_itens(*)',
    ordem: 'numero',
    asc: false,
  });

  let selecionado = null;

  raiz.innerHTML = `
    <div class="abas" id="abas">
      <button type="button" class="aba aba-ativa" data-aba="pedidos">Pedidos</button>
      <button type="button" class="aba" data-aba="novo" id="aba-novo" hidden>Novo Pedido</button>
    </div>
    <div id="painel-pedidos">
    <div class="cartao">
      <div class="cartao-topo"><h2>${pedidos.length} pedido(s) de transferência</h2>
        ${podeEditar ? '<button type="button" class="botao-primario" id="novo-pedido">Novo pedido de transferência</button>' : ''}
      </div>
      <p class="sub">Abra os itens, registre o recebimento e a nota fiscal, edite, exclua ou imprima o pedido.</p>
      <div class="grade grade-2">
        <label class="campo"><span>Número do Pedido</span>
          <input type="search" id="busca-numero" placeholder="Ex.: PED-2026-00008" autocomplete="off"></label>
        <label class="campo"><span>Código Auxiliar</span>
          <input type="search" id="busca-codigo-auxiliar" placeholder="Número do pedido no CISSPoder" autocomplete="off"></label>
        <label class="campo"><span>Código do fornecedor (CNPJ/CPF ou código)</span>
          <input type="search" id="busca-codigo-fornecedor-lista" placeholder="Ex.: 13406 ou 59.795.061" autocomplete="off"></label>
        <label class="campo"><span>Descrição do fornecedor</span>
          <input type="search" id="busca-descricao-fornecedor" autocomplete="off"></label>
        <label class="campo"><span>Data</span>
          <input type="date" id="busca-data"></label>
      </div>
    </div>

    <div id="barra-selecao" class="cartao" hidden
         style="padding:12px 16px;background:#eef3fb;border-color:#cfe0f6">
      <div class="linha-acoes">
        <strong id="selecionado-info"></strong>
        ${podeEditar ? '<button type="button" class="botao-pequeno" id="editar">Editar</button>' : ''}
        ${podeExcluir ? '<button type="button" class="botao-pequeno botao-perigo" id="excluir">Excluir</button>' : ''}
        <button type="button" class="botao-pequeno" id="cancelar-selecao">Cancelar</button>
      </div>
    </div>

    <div id="lista"></div>
    </div>
    <div id="painel-novo" hidden></div>`;

  const lista = raiz.querySelector('#lista');

  function mostrarAba(nome) {
    for (const b of raiz.querySelectorAll('#abas .aba')) {
      b.classList.toggle('aba-ativa', b.dataset.aba === nome);
    }
    raiz.querySelector('#painel-pedidos').hidden = nome !== 'pedidos';
    raiz.querySelector('#painel-novo').hidden = nome !== 'novo';
  }
  for (const b of raiz.querySelectorAll('#abas .aba')) {
    b.addEventListener('click', () => mostrarAba(b.dataset.aba));
  }
  const barra = raiz.querySelector('#barra-selecao');
  const buscas = {
    numero: raiz.querySelector('#busca-numero'),
    codigoAuxiliar: raiz.querySelector('#busca-codigo-auxiliar'),
    codigoFornecedor: raiz.querySelector('#busca-codigo-fornecedor-lista'),
    descricaoFornecedor: raiz.querySelector('#busca-descricao-fornecedor'),
    data: raiz.querySelector('#busca-data'),
  };
  const normalizar = (t) => String(t || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const soDigitos = (t) => String(t || '').replace(/\D/g, '');

  function atualizarBarra() {
    barra.hidden = !selecionado;
    if (selecionado) {
      raiz.querySelector('#selecionado-info').textContent =
        `Selecionado: ${selecionado.numero} — ${selecionado.fornecedores?.razao_social || '—'}`;
    }
  }

  function cartao(p) {
    const itens = p.transferencia_itens || [];
    const codigoFornecedor = p.fornecedores?.codigo_fornecedor;
    const fornecedor = codigoFornecedor
      ? `${codigoFornecedor} - ${p.fornecedores?.razao_social || '—'}`
      : (p.fornecedores?.razao_social || '—');
    const marcado = selecionado && selecionado.id === p.id;

    return `
      <div class="cartao" data-id="${ui.esc(p.id)}"
           style="${marcado ? 'border-color:#2f7fd1;box-shadow:0 0 0 1px #2f7fd1 inset' : ''}">
        <div class="cartao-topo">
          <div class="linha-acoes" style="align-items:flex-start">
            <input type="radio" name="sel" data-sel="${ui.esc(p.id)}" ${marcado ? 'checked' : ''}
                   style="margin-top:6px;width:18px;height:18px;cursor:pointer">
            <div>
              <h2 style="display:flex;align-items:center;gap:10px">
                ${ui.esc(p.numero)}
                <span class="badge">${p.codigo_auxiliar ? ui.esc(p.codigo_auxiliar) : 'auxiliar não gerado'}</span>
                <span class="badge">${ui.esc(BADGE[p.status] || p.status || '—')}</span>
                <span class="badge ${badgeRecebimento(p.recebimento)}">
                  ${rotuloRecebimento(p.recebimento)}</span>
                <span class="badge">${p.link_pedido ? 'Finalizado' : 'Não Finalizado'}</span>
              </h2>
              <p class="sub" style="margin:6px 0 0">
                ${ui.esc(fornecedor)}${p.loja_id ? ` · ${ui.esc(nomeLoja(p.loja_id))}` : ''} · ${ui.dataBR(p.data_pedido)} · ${itens.length} item(ns) ·
                total <strong>${brl(p.valor_total)}</strong> ·
                ${p.nota_fiscal ? `NF ${ui.esc(p.nota_fiscal)}` : 'sem nota fiscal'}
                ${p.enviado_em ? ` · enviado em ${ui.dataHoraBR(p.enviado_em)}` : ''}
              </p>
            </div>
          </div>
          <div class="linha-acoes">
            <button type="button" class="botao-pequeno" data-itens="${ui.esc(p.id)}">Abrir</button>
            ${podeEditar ? `<button type="button" class="botao-pequeno" data-receber="${ui.esc(p.id)}">Recebimento / NF</button>` : ''}
            <button type="button" class="botao-pequeno" data-imprimir="${ui.esc(p.id)}">Imprimir</button>
          </div>
        </div>
      </div>`;
  }

  function desenhar() {
    const numero = normalizar(buscas.numero.value);
    const codigoAuxiliar = normalizar(buscas.codigoAuxiliar.value);
    const codigoFornecedor = normalizar(buscas.codigoFornecedor.value);
    const codigoFornecedorDigitos = soDigitos(buscas.codigoFornecedor.value);
    const descricaoFornecedor = normalizar(buscas.descricaoFornecedor.value);
    const data = buscas.data.value;
    const filtrando = numero || codigoAuxiliar || codigoFornecedor || descricaoFornecedor || data;
    const visiveis = pedidos.filter((p) => {
      const f = p.fornecedores || {};
      if (numero && !normalizar(p.numero).includes(numero)) return false;
      if (codigoAuxiliar && !normalizar(p.codigo_auxiliar).includes(codigoAuxiliar)) return false;
      if (codigoFornecedor
        && !normalizar(f.codigo_fornecedor).includes(codigoFornecedor)
        && !(codigoFornecedorDigitos
          && soDigitos(f.cnpj_cpf).includes(codigoFornecedorDigitos))) return false;
      if (descricaoFornecedor
        && !normalizar(f.razao_social).includes(descricaoFornecedor)
        && !normalizar(f.nome_fantasia).includes(descricaoFornecedor)) return false;
      if (data && String(p.data_pedido || p.criado_em || '').slice(0, 10) !== data) return false;
      return true;
    });

    lista.innerHTML = visiveis.length
      ? visiveis.map(cartao).join('')
      : ui.vazio(filtrando ? 'Nenhum pedido encontrado.' : 'Nenhum pedido de transferência gerado.');
    ligar();
    atualizarBarra();
  }

  function ligar() {
    for (const r of lista.querySelectorAll('[data-sel]')) {
      r.addEventListener('change', () => {
        selecionado = pedidos.find((p) => p.id === r.dataset.sel) || null;
        desenhar();
      });
    }
    for (const b of lista.querySelectorAll('[data-itens]')) {
      b.addEventListener('click', () => modalNovo(pedidos.find((p) => p.id === b.dataset.itens)));
    }
    for (const b of lista.querySelectorAll('[data-receber]')) {
      b.addEventListener('click', () => modalRecebimento(pedidos.find((p) => p.id === b.dataset.receber)));
    }
    for (const b of lista.querySelectorAll('[data-imprimir]')) {
      b.addEventListener('click', () => imprimir(pedidos.find((p) => p.id === b.dataset.imprimir)));
    }
  }

  for (const campo of Object.values(buscas)) campo.addEventListener('input', desenhar);

  // ------------------------------------------------------------- editar
  function modalEditar(p) {
    const itens = (p.transferencia_itens || []).map((i) => ({ ...i }));
    const removidos = [];

    const { fechar, corpo } = ui.modal({
      titulo: `Editar pedido — ${p.numero}`,
      largura: '960px',
      corpo: `
        <form id="form" class="grade grade-2">
          ${ui.campoTexto('Número', 'numero', p.numero, { obrigatorio: true })}
          ${ui.campoSelect('Situação', 'status',
            SITUACOES.map((s) => ({ valor: s, rotulo: BADGE[s] })), p.status || 'gerado')}
          ${ui.campoTexto('Data do pedido', 'data_pedido', p.data_pedido || '', { tipo: 'date' })}
          ${ui.campoSelect('Loja', 'loja_id',
            [{ valor: '', rotulo: 'Selecione a loja' }, ...LOJAS], p.loja_id || '')}
          ${ui.campoTexto('Nota fiscal', 'nota_fiscal', p.nota_fiscal || '')}
          ${ui.campoSelect('Recebimento', 'recebimento',
            RECEBIMENTOS, p.recebimento || 'nao', { obrigatorio: true })}
          <label class="campo"><span>Observação</span>
            <input name="observacao" value="${ui.esc(p.observacao || '')}"></label>

          <div class="campo-largo" style="margin-top:6px">
            <div class="cartao-topo" style="margin-bottom:8px">
              <strong>Itens do pedido</strong>
              <button type="button" class="botao-pequeno" id="add-item">Adicionar item</button>
            </div>
            <div class="tabela-rolagem"><table id="tabela-itens">
              <thead><tr><th>SKU</th><th>Descrição</th>
                <th>QTD Pedido</th><th>UN Pedido</th><th>CUSTO Pedido</th><th>TIPO</th><th class="num">Total</th>
                <th>QTD Nota Fiscal</th><th>UN Nota Fiscal</th><th>CUSTO Nota Fiscal</th>
                <th class="num">Total NF</th><th></th></tr></thead>
              <tbody></tbody>
              <tfoot><tr><th colspan="6">Total do pedido</th>
                <th class="num" id="total-itens">—</th><th></th></tr></tfoot>
            </table></div>
          </div>

          <div class="linha-acoes campo-largo">
            <button type="submit" class="botao-primario">Salvar</button>
            <button type="button" id="cancelar">Cancelar</button>
          </div>
        </form>`,
    });

    const tbody = corpo.querySelector('#tabela-itens tbody');
    const totalEl = corpo.querySelector('#total-itens');

    function recalcular() {
      let total = 0;
      for (const i of itens) {
        const qtd = Number(i.quantidade) || 0;
        const custo = Number(i.valor_de_custo_do_fornecedor) || 0;
        i.valor_total = Math.round(qtd * custo * 100) / 100;
        total += i.valor_total;
      }
      totalEl.textContent = brl(total);
    }

    function desenharItens() {
      tbody.innerHTML = itens.map((i, idx) => `
        <tr data-i="${idx}">
          <td><input data-campo="sku" value="${ui.esc(i.sku || '')}" style="width:90px"></td>
          <td><input data-campo="descricao" value="${ui.esc(i.descricao || '')}" style="min-width:180px"></td>
          <td><input data-campo="quantidade" type="number" step="0.001"
                     value="${i.quantidade ?? ''}" style="width:80px"></td>
          <td><input data-campo="unidade" value="${ui.esc(i.unidade || '')}" style="width:60px"></td>
          <td><input data-campo="valor_de_custo_do_fornecedor" type="number" step="0.01"
                     value="${i.valor_de_custo_do_fornecedor ?? ''}" style="width:90px"></td>
          <td><select data-campo="tipo" style="width:95px">
            <option value="COMPRA" ${i.tipo !== 'BONIF.' ? 'selected' : ''}>COMPRA</option>
            <option value="BONIF." ${i.tipo === 'BONIF.' ? 'selected' : ''}>BONIF.</option>
          </select></td>
          <td class="num">${brl(i.valor_total)}</td>
          <td><input data-campo="quantidade_nf" type="number" step="0.001"
                     value="${i.quantidade_nf ?? ''}" style="width:80px"></td>
          <td><input data-campo="unidade_nf" value="${ui.esc(i.unidade_nf || '')}" style="width:60px"></td>
          <td><input data-campo="valor_de_custo_nf" type="number" step="0.01"
                     value="${i.valor_de_custo_nf ?? ''}" style="width:90px"></td>
          <td class="num">${brl(i.valor_total_nf)}</td>
          <td><button type="button" class="botao-pequeno botao-perigo"
                     data-remover-item="${idx}">×</button></td>
        </tr>`).join('') || '<tr><td colspan="12">Pedido sem itens.</td></tr>';

      for (const input of tbody.querySelectorAll('[data-campo]')) {
        input.addEventListener('input', () => {
          const idx = Number(input.closest('tr').dataset.i);
          const campo = input.dataset.campo;
          const numericos = ['quantidade', 'valor_de_custo_do_fornecedor',
                             'quantidade_nf', 'valor_de_custo_nf'];
          itens[idx][campo] = numericos.includes(campo)
            ? (input.value === '' ? null : Number(input.value))
            : input.value;
          recalcular();
          desenharTotais();
        });
      }

      for (const b of tbody.querySelectorAll('[data-remover-item]')) {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.removerItem);
          const item = itens[idx];
          if (item && item.id) removidos.push(item.id);
          itens.splice(idx, 1);
          recalcular();
          desenharItens();
        });
      }

      recalcular();
    }

    function desenharTotais() {
      for (const tr of tbody.querySelectorAll('tr[data-i]')) {
        const idx = Number(tr.dataset.i);
        const celulas = tr.querySelectorAll('td');
        if (celulas[6] && itens[idx]) celulas[6].textContent = brl(itens[idx].valor_total);
      }
    }

    desenharItens();

    corpo.querySelector('#add-item').addEventListener('click', () => {
      itens.push({
        descricao: '', quantidade: 1, unidade: 'UN', valor_de_custo_do_fornecedor: 0, tipo: 'COMPRA',
        quantidade_nf: null, unidade_nf: 'UN', valor_de_custo_nf: null,
      });
      desenharItens();
    });

    corpo.querySelector('#cancelar').addEventListener('click', fechar);

    corpo.querySelector('#form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = ui.dadosDoForm(ev.target);
      const botao = ev.target.querySelector('button[type="submit"]');
      botao.disabled = true;
      botao.textContent = 'Salvando…';

      try {
        await atualizar('transferencias_geradas', p.id, {
          numero: d.numero,
          status: d.status,
          data_pedido: d.data_pedido || null,
          nota_fiscal: d.nota_fiscal || null,
          nota_fiscal_em: d.nota_fiscal ? new Date().toISOString() : null,
          recebimento: d.recebimento || 'nao',
          observacao: d.observacao || null,
          loja_id: d.loja_id || null,
        });

        for (const id of removidos) {
          await sb.from('transferencia_itens').delete().eq('id', id);
        }

        for (const i of itens) {
          // valor_total é coluna gerada no banco (qtd × custo)
          // valor_total e valor_total_nf são colunas geradas no banco
          const dados = {
            sku: i.sku || null,
            descricao: i.descricao || '(sem descrição)',
            quantidade: Number(i.quantidade) || 0,
            unidade: i.unidade || 'UN',
            valor_de_custo_do_fornecedor: Number(i.valor_de_custo_do_fornecedor) || 0,
            tipo: i.tipo === 'BONIF.' ? 'BONIF.' : 'COMPRA',
            quantidade_nf: i.quantidade_nf === null || i.quantidade_nf === ''
              ? null : Number(i.quantidade_nf),
            unidade_nf: i.unidade_nf || null,
            valor_de_custo_nf: i.valor_de_custo_nf === null || i.valor_de_custo_nf === ''
              ? null : Number(i.valor_de_custo_nf),
          };
          if (i.id) await sb.from('transferencia_itens').update(dados).eq('id', i.id);
          else await sb.from('transferencia_itens').insert({ ...dados, pedido_id: p.id });
        }

        fechar();
        ui.toast('Pedido atualizado.');
        selecionado = null;
        ctx.recarregar();
      } catch (erro) {
        ui.toast(erro.message, 'erro');
        botao.disabled = false;
        botao.textContent = 'Salvar';
      }
    });
  }

  // ------------------------------------------------------------- novo
  async function modalNovo(pedidoEditar = null) {
    const ano = new Date().getFullYear();
    const maior = pedidos.reduce((m, p) => {
      const n = Number(String(p.numero || '').split('-').pop()) || 0;
      return Math.max(m, n);
    }, 0);
    const numeroSugerido = `PED-${ano}-${String(maior + 1).padStart(5, '0')}`;
    const hoje = new Date().toISOString().slice(0, 10);
    const itens = pedidoEditar ? (pedidoEditar.transferencia_itens || []).map((i) => ({ ...i })) : [];

    const painel = raiz.querySelector('#painel-novo');
    const abaNovo = raiz.querySelector('#aba-novo');
    abaNovo.textContent = pedidoEditar ? pedidoEditar.numero : 'Novo Pedido';
    abaNovo.hidden = false;
    mostrarAba('novo');
    painel.innerHTML = `
      <div class="abas" id="subabas">
        <button type="button" class="aba aba-ativa" data-sub="dados">Dados Básicos</button>
        <button type="button" class="aba" data-sub="produtos">Produtos</button>
        <button type="button" class="aba" data-sub="financeiro">Financeiro</button>
        <button type="button" class="aba" data-sub="arquivo">Arquivo</button>
        <button type="button" class="aba" data-sub="agendamento">Agendamento</button>
      </div>
      <form id="form-novo">
        <div id="sub-dados">
          <div class="cartao">
            <div class="cartao-topo"><h2>${pedidoEditar ? `Editar pedido — ${ui.esc(pedidoEditar.numero)}` : 'Novo pedido de transferência'}</h2></div>
            <div class="grade grade-2">
              <label class="campo"><span>Número</span>
                <input name="numero" value="${pedidoEditar ? ui.esc(pedidoEditar.numero) : numeroSugerido}" readonly
                       style="background:#eef2f7;color:#5b6b80"></label>
              <label class="campo"><span>Código do fornecedor (CNPJ/CPF ou código) *</span>
                <input name="fornecedor_codigo" list="lista-fornecedor-codigo" required
                       placeholder="Ex.: 13406 ou 59.795.061" autocomplete="off">
                <datalist id="lista-fornecedor-codigo"></datalist></label>
              <label class="campo"><span>Descrição do fornecedor</span>
                <input name="fornecedor_descricao" list="lista-fornecedor-descricao"
                       placeholder="Nome do fornecedor" autocomplete="off">
                <datalist id="lista-fornecedor-descricao"></datalist></label>
              ${ui.campoTexto('Data do pedido', 'data_pedido', pedidoEditar?.data_pedido || hoje, { tipo: 'date' })}
              ${ui.campoSelect('Loja', 'loja_id',
                [{ valor: '', rotulo: 'Selecione a loja' }, ...LOJAS],
                pedidoEditar?.loja_id || '', { obrigatorio: true })}
              ${ui.campoTexto('Código Auxiliar', 'codigo_auxiliar', pedidoEditar?.codigo_auxiliar || '')}
              ${ui.campoTexto('Número do Pedido do Fornecedor', 'numero_pedido_fornecedor',
                pedidoEditar?.numero_pedido_fornecedor || '')}
              <label class="campo"><span>STATUS</span>
                <input value="${pedidoEditar?.link_pedido ? 'Finalizado' : 'Não Finalizado'}"
                  readonly style="background:#eef1f5;color:#5b6b7f"></label>
              <label class="campo" style="grid-column:-2 / -1;grid-row:span 2"><span>Observação</span>
                <textarea name="observacao" rows="4"
                  style="width:100%;height:100%;resize:vertical">${ui.esc(pedidoEditar?.observacao || '')}</textarea></label>
              <label class="campo" style="grid-column:1 / 4"><span>Link do Pedido</span>
                <input name="link_pedido" value="${ui.esc(pedidoEditar?.link_pedido || '')}"
                  placeholder="Endereço do pedido no GitHub"></label>
            </div>
          </div>
        </div>

        <div id="sub-produtos" hidden>
          <div class="cartao">
            <div class="cartao-topo"><h2>Consultar produtos</h2></div>
            <div class="grade grade-2">
              <label class="campo"><span>SKU/EAN</span>
                <input id="busca-sku" placeholder="Digite o SKU ou EAN" autocomplete="off"></label>
              <label class="campo"><span>Descrição do Produto</span>
                <input id="busca-descricao" placeholder="Digite a descrição do produto" autocomplete="off"></label>
              <label class="campo"><span>Código do Produto Por Fornecedor</span>
                <input id="busca-codigo-fornecedor" placeholder="Código interno do fornecedor" autocomplete="off"></label>
            </div>
            <p class="sub" id="produtos-info">Digite o SKU/EAN ou a descrição para consultar.</p>
            <div class="tabela-rolagem"><table id="tabela-produtos">
              <thead><tr><th>SKU</th><th>EAN</th><th>Código do Produto Por Fornecedor</th><th>Descrição</th>
                <th>Valor Unitário</th><th>Quantidade</th><th class="num">Subtotal</th><th></th></tr></thead>
              <tbody></tbody>
            </table></div>
          </div>
          <div class="cartao">
            <div style="margin-top:14px">
              <div class="cartao-topo" style="margin-bottom:8px">
                <strong>Itens do pedido</strong>
                
              </div>
              <div class="tabela-rolagem"><table id="tabela-itens-novo">
                <thead><tr><th>SKU</th><th>EAN</th><th>Código do Produto Por Fornecedor</th><th>Descrição</th><th>QTD Pedido</th>
                  <th>UN Pedido</th><th>CUSTO Pedido</th><th>TIPO</th><th class="num">Total</th><th></th></tr></thead>
                <tbody></tbody>
                <tfoot><tr><th colspan="8">Total do pedido</th>
                  <th class="num" id="total-novo">—</th><th></th></tr></tfoot>
              </table></div>
            </div>
          </div>
        </div>

        <div id="sub-financeiro" hidden>
          <div class="cartao">
            <div class="cartao-topo"><h2>Financeiro</h2></div>
            <div class="grade grade-2">
              ${ui.campoSelect('Forma de Pagamento', 'forma_pagamento',
                [{ valor: '', rotulo: 'Selecione' },
                 { valor: 'boleto', rotulo: 'Boleto' },
                 { valor: 'pix', rotulo: 'Pix' },
                 { valor: 'transferencia', rotulo: 'Transferência' },
                 { valor: 'cartao', rotulo: 'Cartão' },
                 { valor: 'dinheiro', rotulo: 'Dinheiro' }], pedidoEditar?.forma_pagamento || '')}
              ${ui.campoTexto('Prazo', 'prazo', pedidoEditar?.prazo || '', { placeholder: 'Ex.: 14/21/28 dias' })}
              ${ui.campoTexto('Data e hora do agendamento', 'agendamento',
                pedidoEditar?.agendamento ? pedidoEditar.agendamento.slice(0, 16) : '',
                { tipo: 'datetime-local' })}
            </div>
          </div>
        </div>

        <div id="sub-arquivo" hidden>
          <div class="cartao">
            <div class="cartao-topo"><h2>Arquivo</h2></div>
            <div class="grade grade-2">
              <label class="campo" style="grid-column:1 / 4"><span>PDF do Vendedor</span>
                <input name="pdf_vendedor" value="${ui.esc(pedidoEditar?.pdf_vendedor || '')}"
                  placeholder="Endereço do PDF do vendedor"></label>
            </div>
          </div>
        </div>

        <div id="sub-agendamento" hidden>
          <div class="cartao">
            <div class="cartao-topo"><h2>Agendamento</h2></div>
            <p class="sub">Escolha a data, veja o dia da semana e selecione um horário livre.</p>
            <input type="hidden" name="agendamento_data" value="${ui.esc(pedidoEditar?.agendamento_data || '')}">
            <input type="hidden" name="agendamento_hora" value="${ui.esc(pedidoEditar?.agendamento_hora || '')}">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px" id="agenda-grid">
              <div>
                <h3>1. Data</h3>
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
                  <button type="button" class="botao-pequeno" id="agenda-prev" aria-label="Mês anterior">‹</button>
                  <strong id="agenda-mes" style="text-transform:capitalize"></strong>
                  <button type="button" class="botao-pequeno" id="agenda-next" aria-label="Próximo mês">›</button>
                </div>
                <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;color:#5b6577;font-size:.8rem">
                  <span>dom</span><span>seg</span><span>ter</span><span>qua</span><span>qui</span><span>sex</span><span>sáb</span>
                </div>
                <div id="agenda-days" style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px"></div>
              </div>
              <div>
                <h3>2. Horário</h3>
                <p id="agenda-seldate" style="font-size:1.25rem;font-weight:800;text-transform:capitalize">Selecione uma data</p>
                <div id="agenda-slots" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:8px"></div>
                <p class="sub" id="agenda-msg"></p>
              </div>
            </div>
          </div>
        </div>

        <div class="linha-acoes" style="margin-top:14px">
          <button type="submit" class="botao-primario">${pedidoEditar ? 'Salvar pedido' : 'Criar pedido'}</button>
          <button type="button" id="cancelar-novo">Cancelar</button>
        </div>
      </form>`;
    const corpo = painel;
    const fechar = () => {
      painel.innerHTML = '';
      raiz.querySelector('#aba-novo').hidden = true;
      mostrarAba('pedidos');
    };

    for (const b of corpo.querySelectorAll('#subabas .aba')) {
      b.addEventListener('click', () => {
        for (const x of corpo.querySelectorAll('#subabas .aba')) {
          x.classList.toggle('aba-ativa', x === b);
        }
        for (const nome of ['dados', 'produtos', 'financeiro', 'arquivo', 'agendamento']) {
          corpo.querySelector(`#sub-${nome}`).hidden = nome !== b.dataset.sub;
        }
      });
    }

    // Agendamento: calendário e horários no modelo Agendamento_de_dia__data_e_hora.html
    (() => {
      const HORAS = [];
      for (let h = 8; h < 18; h++) { HORAS.push(String(h).padStart(2,'0')+':00'); HORAS.push(String(h).padStart(2,'0')+':30'); }
      const hojeD = new Date(); hojeD.setHours(0,0,0,0);
      const inpData = corpo.querySelector('[name="agendamento_data"]');
      const inpHora = corpo.querySelector('[name="agendamento_hora"]');
      let dataSel = inpData.value || null;
      let horaSel = inpHora.value || null;
      let vis = dataSel ? new Date(+dataSel.slice(0,4), +dataSel.slice(5,7)-1, 1)
                        : new Date(hojeD.getFullYear(), hojeD.getMonth(), 1);
      const iso = (d) => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      const fmt = (k) => { const p=k.split('-'); return new Date(+p[0],p[1]-1,+p[2])
        .toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}); };
      function renderAgenda() {
        corpo.querySelector('#agenda-mes').textContent =
          vis.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
        const box = corpo.querySelector('#agenda-days'); box.innerHTML = '';
        for (let i=0;i<vis.getDay();i++) box.appendChild(document.createElement('span'));
        const n = new Date(vis.getFullYear(), vis.getMonth()+1, 0).getDate();
        for (let d=1; d<=n; d++) {
          const dt = new Date(vis.getFullYear(), vis.getMonth(), d), k = iso(dt);
          const b = document.createElement('button');
          b.type='button'; b.textContent=d;
          b.style.cssText='aspect-ratio:1;border:0;background:none;border-radius:8px;font-weight:600;cursor:pointer';
          if ((dt<hojeD || dt.getDay()===0) && k!==dataSel) { b.disabled=true; b.style.opacity='.4'; }
          if (+dt===+hojeD) b.style.boxShadow='inset 0 0 0 2px #d7dde7';
          if (k===dataSel) { b.style.background='#f2a900'; b.style.color='#14213d'; }
          b.addEventListener('click', () => { dataSel=k; horaSel=null; inpData.value=k; inpHora.value=''; renderAgenda(); });
          box.appendChild(b);
        }
        corpo.querySelector('#agenda-seldate').textContent = dataSel ? fmt(dataSel) : 'Selecione uma data';
        const slots = corpo.querySelector('#agenda-slots'); slots.innerHTML='';
        if (dataSel) {
          const agora = new Date(), ehHoje = dataSel===iso(hojeD);
          for (const h of HORAS) {
            const b=document.createElement('button');
            b.type='button'; b.textContent=h;
            b.style.cssText='border:1px solid #d7dde7;background:none;border-radius:8px;padding:8px 0;font-weight:600;cursor:pointer';
            if (h===horaSel) { b.style.background='#f2a900'; b.style.color='#14213d'; b.style.borderColor='#f2a900'; }
            if (ehHoje) { const p=h.split(':');
              if ((+p[0]*60+ +p[1]) <= agora.getHours()*60+agora.getMinutes() && h!==horaSel) {
                b.disabled=true; b.style.textDecoration='line-through'; b.style.opacity='.5'; } }
            b.addEventListener('click', () => { horaSel=h; inpHora.value=h; renderAgenda(); });
            slots.appendChild(b);
          }
        }
        corpo.querySelector('#agenda-msg').textContent =
          (dataSel && horaSel) ? `Agendado para ${fmt(dataSel)} às ${horaSel}.` : '';
      }
      corpo.querySelector('#agenda-prev').addEventListener('click', () => {
        const p=new Date(vis.getFullYear(),vis.getMonth()-1,1);
        if (p>=new Date(hojeD.getFullYear(),hojeD.getMonth(),1) || (dataSel && p<=vis)) { vis=p; renderAgenda(); }
      });
      corpo.querySelector('#agenda-next').addEventListener('click', () => {
        vis=new Date(vis.getFullYear(),vis.getMonth()+1,1); renderAgenda();
      });
      renderAgenda();
    })();

    // fornecedores para o campo de busca (código - razão social)
    const fornecedores = [];
    for (let ini = 0; ; ini += 1000) {
      const { data, error } = await sb.from('fornecedores')
        .select('id, codigo_fornecedor, razao_social, cnpj_cpf')
        .order('codigo_fornecedor').range(ini, ini + 999);
      if (error || !data || !data.length) break;
      fornecedores.push(...data);
      if (data.length < 1000) break;
    }
    corpo.querySelector('#lista-fornecedor-codigo').innerHTML = fornecedores
      .map((f) => `<option value="${ui.esc(f.codigo_fornecedor)}" label="${ui.esc(f.razao_social)}"></option>`).join('');
    corpo.querySelector('#lista-fornecedor-descricao').innerHTML = fornecedores
      .map((f) => `<option value="${ui.esc(f.razao_social)}" label="${ui.esc(f.codigo_fornecedor)}"></option>`).join('');
    const campoCodigo = corpo.querySelector('[name="fornecedor_codigo"]');
    const campoDescricao = corpo.querySelector('[name="fornecedor_descricao"]');
    if (pedidoEditar) {
      const f = fornecedores.find((x) => x.id === pedidoEditar.fornecedor_id);
      if (f) { campoCodigo.value = f.codigo_fornecedor; campoDescricao.value = f.razao_social; }
    }
    const soDigitos = (v) => String(v || '').replace(/\D/g, '');
    campoCodigo.addEventListener('change', () => {
      const f = fornecedores.find((x) => String(x.codigo_fornecedor) === campoCodigo.value.trim())
        || fornecedores.find((x) => soDigitos(x.cnpj_cpf) === soDigitos(campoCodigo.value));
      if (f) { campoCodigo.value = f.codigo_fornecedor; campoDescricao.value = f.razao_social; }
    });
    campoDescricao.addEventListener('change', () => {
      const f = fornecedores.find((x) => x.razao_social === campoDescricao.value.trim());
      if (f) campoCodigo.value = f.codigo_fornecedor;
    });

    const tbody = corpo.querySelector('#tabela-itens-novo tbody');
    const totalEl = corpo.querySelector('#total-novo');

    function recalcular() {
      let total = 0;
      for (const i of itens) {
        i.valor_total = Math.round((Number(i.quantidade) || 0)
          * (Number(i.valor_de_custo_do_fornecedor) || 0) * 100) / 100;
        total += i.valor_total;
      }
      totalEl.textContent = brl(total);
      return total;
    }

    function desenharItens() {
      tbody.innerHTML = itens.map((i, idx) => `
        <tr data-i="${idx}">
          <td>${ui.esc(i.sku || '')}</td>
          <td>${ui.esc(i.ean || '')}</td>
          <td>${ui.esc(i.codigo_produto_fornecedor || '')}</td>
          <td>${ui.esc(i.descricao || '')}</td>
          <td><input data-campo="quantidade" type="number" step="0.001"
                     value="${i.quantidade ?? ''}" style="width:80px"></td>
          <td><input data-campo="unidade" value="${ui.esc(i.unidade || 'UN')}" style="width:60px"></td>
          <td><input data-campo="valor_de_custo_do_fornecedor" type="number" step="0.01"
                     value="${i.valor_de_custo_do_fornecedor ?? ''}" style="width:90px"></td>
          <td><select data-campo="tipo" style="width:95px">
            <option value="COMPRA" ${i.tipo !== 'BONIF.' ? 'selected' : ''}>COMPRA</option>
            <option value="BONIF." ${i.tipo === 'BONIF.' ? 'selected' : ''}>BONIF.</option>
          </select></td>
          <td class="num">${brl(i.valor_total)}</td>
          <td><button type="button" class="botao-pequeno botao-perigo"
                     data-remover-item="${idx}">×</button></td>
        </tr>`).join('') || '<tr><td colspan="10">Nenhum item. Adicione pela aba Produtos.</td></tr>';

      for (const input of tbody.querySelectorAll('[data-campo]')) {
        input.addEventListener('input', () => {
          const idx = Number(input.closest('tr').dataset.i);
          const campo = input.dataset.campo;
          itens[idx][campo] = ['quantidade', 'valor_de_custo_do_fornecedor'].includes(campo)
            ? (input.value === '' ? null : Number(input.value)) : input.value;
          recalcular();
          const cel = input.closest('tr').querySelectorAll('td')[8];
          if (cel) cel.textContent = brl(itens[idx].valor_total);
        });
      }
      for (const b of tbody.querySelectorAll('[data-remover-item]')) {
        b.addEventListener('click', () => {
          itens.splice(Number(b.dataset.removerItem), 1);
          desenharItens();
        });
      }
      recalcular();
    }
    desenharItens();

    if (itens.some((i) => !i.ean && i.sku)) {
      sb.from('produtos').select('sku, ean')
        .in('sku', itens.filter((i) => !i.ean).map((i) => i.sku)).then(({ data }) => {
          const mapa = new Map((data || []).map((p) => [String(p.sku), p.ean]));
          for (const i of itens) if (!i.ean) i.ean = mapa.get(String(i.sku)) || '';
          desenharItens();
        });
    }
    corpo.querySelector('#cancelar-novo').addEventListener('click', fechar);

    // ------------------------------------------------- aba Produtos
    const buscaSku = corpo.querySelector('#busca-sku');
    const buscaDescricao = corpo.querySelector('#busca-descricao');
    const buscaCodigoFornecedor = corpo.querySelector('#busca-codigo-fornecedor');
    const tbodyProdutos = corpo.querySelector('#tabela-produtos tbody');
    const infoProdutos = corpo.querySelector('#produtos-info');
    let timerBusca = null;

    async function consultarProdutos() {
      const sku = buscaSku.value.trim();
      const descricao = buscaDescricao.value.trim();
      const codigoFornecedor = buscaCodigoFornecedor.value.trim();
      if (!sku && descricao.length < 3 && !codigoFornecedor) {
        tbodyProdutos.innerHTML = '';
        infoProdutos.textContent = 'Digite o SKU/EAN ou a descrição para consultar.';
        return;
      }
      infoProdutos.textContent = 'Consultando…';
      let produtos;
      if (codigoFornecedor) {
        // Código Interno do Fornecedor fica em preco_tabelado.codigo_fornecedor
        const { data, error } = await sb.from('preco_tabelado')
          .select('codigo_fornecedor, produtos!inner(sku, ean, descricao)')
          .eq('codigo_fornecedor', codigoFornecedor).limit(50);
        if (error) { infoProdutos.textContent = error.message; return; }
        produtos = (data || []).map((r) => ({
          ...r.produtos, codigo_produto_fornecedor: r.codigo_fornecedor,
        }));
      } else {
        if (sku) {
          const { data, error } = await sb.from('produtos')
            .select('sku, ean, descricao').or(`sku.eq.${sku},ean.eq.${sku}`).limit(50);
          if (error) { infoProdutos.textContent = error.message; return; }
          produtos = data || [];
        } else {
          // descrição: primeiro os que começam com o termo, depois palavra inteira
          const [inicio, meio] = await Promise.all([
            sb.from('produtos').select('sku, ean, descricao')
              .ilike('descricao', `${descricao}%`).order('descricao').limit(50),
            sb.from('produtos').select('sku, ean, descricao')
              .ilike('descricao', `% ${descricao}%`).order('descricao').limit(50),
          ]);
          if (inicio.error || meio.error) {
            infoProdutos.textContent = (inicio.error || meio.error).message; return;
          }
          const vistos = new Set();
          produtos = [...(inicio.data || []), ...(meio.data || [])]
            .filter((p) => !vistos.has(p.sku) && vistos.add(p.sku)).slice(0, 50);
        }
      }
      infoProdutos.textContent = produtos.length
        ? `${produtos.length} produto(s) encontrado(s). Informe valor unitário e quantidade e clique em Adicionar.`
        : 'Nenhum produto encontrado.';
      tbodyProdutos.innerHTML = produtos.map((p, idx) => `
        <tr data-i="${idx}">
          <td class="mono">${ui.esc(p.sku || '')}</td>
          <td class="mono">${ui.esc(p.ean || '')}</td>
          <td class="mono">${ui.esc(p.codigo_produto_fornecedor || '')}</td>
          <td>${ui.esc(p.descricao || '')}</td>
          <td><input data-prod="valor" type="number" step="0.01" min="0" value="0" style="width:100px"></td>
          <td><input data-prod="quantidade" type="number" step="0.001" min="0" value="1" style="width:80px"></td>
          <td class="num" data-prod="subtotal">${brl(0)}</td>
          <td><button type="button" class="botao-pequeno" data-adicionar="${idx}">Adicionar</button></td>
        </tr>`).join('');

      for (const tr of tbodyProdutos.querySelectorAll('tr[data-i]')) {
        const atualizarSubtotal = () => {
          const valor = Number(tr.querySelector('[data-prod="valor"]').value) || 0;
          const qtd = Number(tr.querySelector('[data-prod="quantidade"]').value) || 0;
          tr.querySelector('[data-prod="subtotal"]').textContent = brl(valor * qtd);
        };
        tr.querySelector('[data-prod="valor"]').addEventListener('input', atualizarSubtotal);
        tr.querySelector('[data-prod="quantidade"]').addEventListener('input', atualizarSubtotal);
      }
      for (const b of tbodyProdutos.querySelectorAll('[data-adicionar]')) {
        b.addEventListener('click', () => {
          const p = produtos[Number(b.dataset.adicionar)];
          const tr = b.closest('tr');
          const valor = Number(tr.querySelector('[data-prod="valor"]').value) || 0;
          const qtd = Number(tr.querySelector('[data-prod="quantidade"]').value) || 0;
          if (qtd <= 0) { ui.toast('Informe a quantidade.', 'erro'); return; }
          itens.push({
            sku: p.sku, ean: p.ean, codigo_produto_fornecedor: p.codigo_produto_fornecedor || null,
            descricao: p.descricao, quantidade: qtd, unidade: 'UN',
            valor_de_custo_do_fornecedor: valor, tipo: 'COMPRA',
          });
          desenharItens();
          ui.toast(`${p.sku} - ${p.descricao} adicionado ao pedido.`);
        });
      }
    }
    for (const campo of [buscaSku, buscaDescricao, buscaCodigoFornecedor]) {
      campo.addEventListener('input', () => {
        clearTimeout(timerBusca);
        timerBusca = setTimeout(consultarProdutos, 400);
      });
    }

    corpo.querySelector('#form-novo').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = ui.dadosDoForm(ev.target);
      const codigo = String(d.fornecedor_codigo || '').trim();
      const soDigitos = (v) => String(v || '').replace(/\D/g, '');
      const fornecedor = fornecedores.find((f) => String(f.codigo_fornecedor) === codigo)
        || fornecedores.find((f) => soDigitos(f.cnpj_cpf) === soDigitos(codigo))
        || fornecedores.find((f) => f.razao_social === String(d.fornecedor_descricao || '').trim());
      if (!fornecedor) { ui.toast('Selecione um fornecedor da lista.', 'erro'); return; }
      if (!d.loja_id) { ui.toast('Selecione a loja.', 'erro'); return; }
      const validos = itens.filter((i) => String(i.descricao || '').trim());
      if (!validos.length) { ui.toast('Adicione pelo menos um item na aba Produtos.', 'erro'); return; }

      const botao = ev.target.querySelector('button[type="submit"]');
      botao.disabled = true;
      botao.textContent = pedidoEditar ? 'Salvando…' : 'Criando…';
      try {
        const dadosPedido = {
          numero: d.numero,
          fornecedor_id: fornecedor.id,
          valor_total: recalcular(),
          data_pedido: d.data_pedido || hoje,
          status: 'gerado',
          recebimento: 'nao',
          observacao: d.observacao || null,
          criado_por: pedidoEditar?.criado_por || ctx.perfil?.id || null,
          loja_id: d.loja_id || null,
          forma_pagamento: d.forma_pagamento || null,
          prazo: d.prazo || null,
          agendamento: d.agendamento ? new Date(d.agendamento).toISOString() : null,
          codigo_auxiliar: d.codigo_auxiliar || null,
          numero_pedido_fornecedor: d.numero_pedido_fornecedor || null,
          link_pedido: d.link_pedido || null,
          pdf_vendedor: d.pdf_vendedor || null,
          agendamento_data: d.agendamento_data || null,
          agendamento_hora: d.agendamento_hora || null,
        };
        let pedido;
        if (pedidoEditar) {
          pedido = await atualizar('transferencias_geradas', pedidoEditar.id, dadosPedido);
          await sb.from('transferencia_itens').delete().eq('pedido_id', pedido.id);
        } else {
          pedido = await criar('transferencias_geradas', dadosPedido);
        }
        const { error } = await sb.from('transferencia_itens').insert(validos.map((i) => ({
          pedido_id: pedido.id,
          sku: i.sku || null,
          descricao: i.descricao,
          quantidade: Number(i.quantidade) || 0,
          unidade: i.unidade || 'UN',
          valor_de_custo_do_fornecedor: Number(i.valor_de_custo_do_fornecedor) || 0,
          codigo_produto_fornecedor: i.codigo_produto_fornecedor || null,
          tipo: i.tipo === 'BONIF.' ? 'BONIF.' : 'COMPRA',
        })));
        if (error) throw new Error(error.message);
        fechar();
        ui.toast(`Pedido ${pedido.numero} ${pedidoEditar ? 'atualizado' : 'criado'}.`);
        ctx.recarregar();
      } catch (erro) {
        ui.toast(erro.message, 'erro');
        botao.disabled = false;
        botao.textContent = pedidoEditar ? 'Salvar pedido' : 'Criar pedido';
      }
    });
  }

  raiz.querySelector('#novo-pedido')?.addEventListener('click', modalNovo);

  // ------------------------------------------------------------- ações
  raiz.querySelector('#editar')?.addEventListener('click', () => {
    if (selecionado) modalNovo(selecionado);
  });

  raiz.querySelector('#excluir')?.addEventListener('click', async () => {
    if (!selecionado) return;
    if (!window.confirm(`Excluir o pedido ${selecionado.numero}? Os itens também serão removidos.`)) return;
    try {
      await excluir('transferencias_geradas', selecionado.id);
      ui.toast('Pedido excluído.');
      selecionado = null;
      ctx.recarregar();
    } catch (erro) { ui.toast(erro.message, 'erro'); }
  });

  raiz.querySelector('#cancelar-selecao').addEventListener('click', () => {
    selecionado = null;
    desenhar();
  });

  // ------------------------------------------------------------- modais
  function modalItens(p) {
    const itens = p.transferencia_itens || [];
    ui.modal({
      titulo: `Itens — ${p.numero}`,
      largura: '760px',
      corpo: itens.length ? `
        <div class="tabela-rolagem"><table>
          <thead><tr><th>SKU</th><th>Descrição</th><th class="num">Qtd</th><th>Un.</th>
            <th class="num">Custo</th><th>TIPO</th><th class="num">Total</th></tr></thead>
          <tbody>
            ${itens.map((i) => `<tr>
              <td class="mono">${ui.esc(i.sku || '')}</td>
              <td>${ui.esc(i.descricao)}</td>
              <td class="num">${num(i.quantidade)}</td>
              <td>${ui.esc(i.unidade || '')}</td>
              <td class="num">${brl(i.valor_de_custo_do_fornecedor)}</td>
              <td>${ui.esc(i.tipo || 'COMPRA')}</td>
              <td class="num">${brl(i.valor_total)}</td>
            </tr>`).join('')}
          </tbody>
          <tfoot><tr><th colspan="6">Total</th><th class="num">${brl(p.valor_total)}</th></tr></tfoot>
        </table></div>` : ui.vazio('Pedido sem itens.'),
    });
  }

  function modalRecebimento(p) {
    const { fechar, corpo } = ui.modal({
      titulo: `Recebimento / NF — ${p.numero}`,
      corpo: `
        ${ui.campoSelect('Recebimento', 'recebimento', RECEBIMENTOS,
          p.recebimento || 'nao', { obrigatorio: true })}
        ${ui.campoTexto('Nota fiscal', 'nota_fiscal', p.nota_fiscal || '', { placeholder: 'número da NF' })}
        <div class="linha-acoes">
          <button type="button" class="botao-primario" id="salvar">Salvar</button>
          <button type="button" id="cancelar">Cancelar</button>
        </div>`,
    });

    corpo.querySelector('#cancelar').addEventListener('click', fechar);
    corpo.querySelector('#salvar').addEventListener('click', async () => {
      const recebimento = corpo.querySelector('[name="recebimento"]').value;
      const nota = corpo.querySelector('[name="nota_fiscal"]').value.trim();
      try {
        await atualizar('transferencias_geradas', p.id, {
          recebimento,
          nota_fiscal: nota || null,
          nota_fiscal_em: nota ? new Date().toISOString() : null,
        });
        fechar();
        ui.toast('Pedido atualizado.');
        ctx.recarregar();
      } catch (erro) { ui.toast(erro.message, 'erro'); }
    });
  }

  async function imprimir(p) {
    try {
      ui.toast('Gerando o HTML do pedido…');
      const itens = p.transferencia_itens || [];
      const { data: prods } = await sb.from('produtos').select('sku, ean')
        .in('sku', itens.map((i) => i.sku).filter(Boolean));
      const eanPorSku = new Map((prods || []).map((x) => [String(x.sku), x.ean]));
      let loja = {};
      if (p.loja_id) {
        const { data } = await sb.from('arm_lojas')
          .select('nome, cnpj_cpf, nome_endereco, numero, bairro, cidade, sigla_estado, cep')
          .eq('id', p.loja_id).maybeSingle();
        loja = data || {};
      }
      const total = itens.reduce((a, i) => a + (Number(i.valor_total) || 0), 0);
      const totalUn = itens.reduce((a, i) => a + (Number(i.quantidade) || 0), 0);
      const numeroExibido = p.codigo_auxiliar || p.numero;
      const fmtCnpj = (v) => {
        const d = String(v || '').replace(/\D/g, '');
        if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
        if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
        return v || '';
      };
      const forn = p.fornecedores?.codigo_fornecedor
        ? `${p.fornecedores.codigo_fornecedor} - ${p.fornecedores.razao_social || ''}`
        : (p.fornecedores?.razao_social || '');
      const endereco = [loja.nome_endereco, loja.numero, loja.bairro,
        loja.cidade && loja.sigla_estado ? `${loja.cidade} - ${loja.sigla_estado}` : loja.cidade,
        loja.cep].filter(Boolean).join(', ');
      const forma = [p.forma_pagamento
        ? p.forma_pagamento.charAt(0).toUpperCase() + p.forma_pagamento.slice(1) : '',
        p.prazo].filter(Boolean).join(' ');
      const linhas = itens.map((i, n) => {
        const pct = total ? Math.round((Number(i.valor_total) || 0) / total * 100) : 0;
        return `<tr><td class="pc" style="text-align:center">${n + 1}</td>
<td><span class="cod">${ui.esc(i.sku || '')}</span></td>
<td><span class="cod">${ui.esc(eanPorSku.get(String(i.sku)) || '')}</span></td>
<td><span class="cod">${ui.esc(i.codigo_produto_fornecedor || '')}</span></td>
<td>${ui.esc(i.descricao || '')}</td>
<td>${ui.esc(i.tipo || 'COMPRA')}</td>
<td>${ui.esc(i.unidade || 'UN')}</td>
<td class="r">${num(i.quantidade)}</td>
<td class="r">${brl(i.valor_de_custo_do_fornecedor)}</td>
<td class="t">${brl(i.valor_total)}</td>
<td class="pc">${pct}%</td></tr>`;
      }).join('');
      const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pedido de Transferência Nº ${ui.esc(numeroExibido)} - Claeck Supermercados</title>
<style>
:root{--az:#16408f;--az2:#0e2c68;--vd:#1f8a4c;--tx:#1b2433;--mu:#6a7487;--ln:#d5dbe6;--zb:#f1f4f9}
*{box-sizing:border-box}
body{margin:0;background:#e9edf4;color:var(--tx);font:14px/1.4 "Segoe UI",Roboto,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;z-index:5;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;padding:10px;background:var(--az2)}
.bar button{border:0;border-radius:6px;padding:8px 14px;font:600 13px "Segoe UI",Arial,sans-serif;cursor:pointer;background:var(--vd);color:#fff}
.sheet{max-width:297mm;margin:16px auto;background:#fff;box-shadow:0 2px 14px rgba(20,30,60,.15);padding:8mm 10mm}
header{display:grid;grid-template-columns:1fr 1.6fr auto;gap:14px;align-items:center;padding-bottom:8px;border-bottom:3px solid var(--az)}
.logo b{display:block;font:800 30px/1 Georgia,serif;color:var(--az)}
.logo span{display:block;margin-top:4px;font-weight:700;font-size:10.5px;letter-spacing:.3em;color:var(--vd)}
.tt{text-align:center}
.tt h1{margin:0;font:700 22px Georgia,serif;letter-spacing:.16em;color:var(--az2)}
.tt div{margin-top:4px;font-size:13px;color:var(--mu);display:flex;gap:8px;justify-content:center;align-items:center}
.tt input{width:auto}
.num{border:2px solid var(--az);border-radius:8px;overflow:hidden;min-width:150px;text-align:center}
.num small{display:block;background:var(--az);color:#fff;padding:3px;font-size:11px}
.num input{border:0;text-align:center;font:800 26px Georgia,serif;color:var(--az2);padding:4px;width:100%}
h2{margin:12px 0 6px;padding:5px 10px;background:var(--zb);border-left:4px solid var(--vd);font-size:12px;letter-spacing:.06em;color:var(--az2)}
.g{display:grid;gap:8px 12px;grid-template-columns:repeat(12,1fr)}
.f{display:flex;flex-direction:column;gap:2px;min-width:0}
.f label{font-size:11px;color:var(--mu)}
input,textarea{width:100%;border:1px solid var(--ln);border-radius:4px;padding:6px 8px;font:inherit;background:#fff;color:var(--tx)}
textarea{resize:none;min-height:70px}
.c3{grid-column:span 3}.c4{grid-column:span 4}.c5{grid-column:span 5}.c6{grid-column:span 6}.c8{grid-column:span 8}
table{width:100%;border-collapse:collapse;font-size:12.5px}
th{background:var(--az);color:#fff;text-align:left;padding:8px 5px;font-weight:600}
th.r,td.r{text-align:right}
td{border-bottom:1px solid var(--ln);padding:5px;vertical-align:top}
tbody tr:nth-child(even){background:var(--zb)}
td .cod{font-size:11px;color:var(--mu);white-space:nowrap}
td.t{font-weight:600;text-align:right;white-space:nowrap}
td.pc{color:var(--mu);text-align:right;white-space:nowrap;padding-right:6px}
.bot{display:grid;grid-template-columns:1.3fr 1fr;gap:16px;margin-top:12px;align-items:start}
.tot{border:2px solid var(--az);border-radius:8px;overflow:hidden}
.tot div{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--ln)}
.tot input{width:110px;text-align:right}
.tot .gt{background:var(--az);color:#fff;border:0;font-size:12px}
.tot .gt b{font:800 23px Georgia,serif}
.ass{display:grid;grid-template-columns:repeat(3,1fr);gap:26px;margin-top:40px;text-align:center;font-size:11.5px;color:var(--mu)}
.ass div{border-top:1px solid var(--tx);padding-top:4px}
@media(max-width:700px){.sheet{padding:14px}.c3,.c4,.c5,.c6,.c8{grid-column:span 12}.bot,header{grid-template-columns:1fr}table{display:block;overflow-x:auto}}
@media print{@page{size:A4 landscape;margin:8mm}body{background:#fff}.bar{display:none!important}.sheet{box-shadow:none;margin:0;padding:0;max-width:none}
input,textarea{border:0!important;padding:1px 0!important;background:transparent!important;appearance:none;-webkit-appearance:none}
tr{break-inside:avoid}}
</style></head><body>
<div class="bar"><button onclick="window.print()">Imprimir / Salvar PDF</button></div>
<main class="sheet">
<header>
<div class="logo"><b>Claeck</b><span>SUPERMERCADOS</span></div>
<div class="tt"><h1>PEDIDO DE COMPRA</h1><div><label>Data do pedido</label><input value="${ui.dataBR(p.data_pedido)}" readonly></div></div>
<div class="num"><small>Nº PEDIDO</small><input value="${ui.esc(numeroExibido)}" readonly aria-label="Número do pedido"></div>
</header>
<h2>DADOS DO FORNECEDOR</h2>
<div class="g">
<div class="f c6"><label>Razão social</label><input value="${ui.esc(forn)}" readonly></div>
<div class="f c3"><label>CNPJ</label><input value="${ui.esc(fmtCnpj(p.fornecedores?.cnpj_cpf))}" readonly></div>
<div class="f c3"><label>Nº da cotação / proposta</label><input value="${ui.esc(p.numero_pedido_fornecedor || '')}" readonly></div>
</div>
<h2>DADOS DA LOJA (ENTREGA)</h2>
<div class="g">
<div class="f c4"><label>Loja</label><input value="${ui.esc(loja.nome || (p.loja_id ? nomeLoja(p.loja_id) : ''))}" readonly></div>
<div class="f c3"><label>CNPJ</label><input value="${ui.esc(fmtCnpj(loja.cnpj_cpf))}" readonly></div>
<div class="f c5"><label>Endereço de entrega</label><input value="${ui.esc(endereco)}" readonly></div>
</div>
<h2>CONDIÇÕES COMERCIAIS</h2>
<div class="g">
<div class="f c4"><label>Forma de pagamento</label><input value="${ui.esc(forma)}" readonly></div>
<div class="f c8"><label>Observações</label><input value="${ui.esc(p.observacao || '')}" readonly></div>
</div>
<h2>ITENS DO PEDIDO</h2>
<table>
<thead><tr><th style="width:26px">#</th><th style="width:70px">SKU</th><th style="width:115px">EAN</th><th style="width:130px">CÓDIGO INTERNO FORNECEDOR</th><th>Descrição do produto</th><th style="width:62px">TIPO</th><th style="width:44px">Und</th><th class="r" style="width:56px">Qtde</th><th class="r" style="width:84px">Unit. (R$)</th><th class="r" style="width:96px">Total (R$)</th><th class="r" style="width:52px">% pedido</th></tr></thead>
<tbody>${linhas}</tbody>
</table>
<div class="bot">
<div class="f"><label>Observações gerais</label><textarea rows="4" readonly>Informar o número do pedido na nota fiscal. Mercadoria sujeita à conferência no recebimento.</textarea></div>
<div class="tot">
<div><span>Itens / volume</span><b>${itens.length} ${itens.length === 1 ? 'item' : 'itens'} · ${num(totalUn)} un</b></div>
<div><span>Subtotal</span><b>${brl(total)}</b></div>
<div><span>Desconto geral (R$)</span><input value="0" readonly aria-label="Desconto geral"></div>
<div><span>Frete / outras despesas (R$)</span><input value="0" readonly aria-label="Frete"></div>
<div class="gt"><span>VALOR TOTAL DO PEDIDO</span><b>${brl(total)}</b></div>
</div>
</div>
<div class="ass"><div>Comprador</div><div>Aprovação / Gerência</div><div>De acordo do fornecedor</div></div>
</main>
</body></html>`;
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      window.open(url, '_blank');
    } catch (e) {
      ui.toast(e.message || 'Não foi possível gerar o pedido.', 'erro');
    }
  }

  desenhar();
}
