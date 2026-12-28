// BeBee Finanças · dashboard estático (roda no GitHub Pages ou abrindo o index.html).
// Os dados vêm de um CSV escolhido no navegador; nada é enviado para servidor nenhum.

// Movimentos que não são receita nem despesa operacional: ficam fora do resultado.
const FORA_GRUPOS = ['Transferência', 'Patrimonio Liquido', 'Investimento'];
const FORA_CATEGORIAS = ['Empréstimos Bancários', 'Pagamento de Empréstimos'];

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const BRLc = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
const pct = (v) => (v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nomeMes = (m) => MESES[Number(m.slice(5, 7)) - 1] + '/' + m.slice(2, 4);
const cor = (i) => getComputedStyle(document.documentElement).getPropertyValue('--c' + i).trim();
const $ = (id) => document.getElementById(id);

let LINHAS = [];
const filtros = { de: '', ate: '', empresa: '', projeto: '', centro: '' };

// ---------- Carregar ----------
function carregarTexto(texto, origem) {
  const rows = d3.csvParse(texto.replace(/^\uFEFF/, ''));
  const faltam = ['mes', 'empresa', 'tipo', 'valor'].filter((c) => !rows.columns.includes(c));
  if (faltam.length) {
    $('erro').textContent = 'O arquivo não tem as colunas: ' + faltam.join(', ') + '. Gere o CSV com o converter_omie.py.';
    $('erro').hidden = false;
    return;
  }
  LINHAS = rows.map((r) => ({
    mes: r.mes, empresa: r.empresa || 'Sem empresa', projeto: r.projeto || 'Sem projeto',
    centro_custo: r.centro_custo || 'Sem departamento', tipo: r.tipo, categoria: r.categoria || '',
    grupo: r.grupo || 'Sem grupo', valor: Number(r.valor) || 0,
  }));
  $('erro').hidden = true;
  $('fonte').textContent = 'Fonte: ' + origem;
  $('carregar').hidden = true;
  $('painel').hidden = false;
  $('resumo-texto').hidden = false;
  Object.keys(filtros).forEach((k) => (filtros[k] = ''));
  desenhar();
}

$('arquivo').addEventListener('change', (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  f.text().then((t) => carregarTexto(t, f.name));
});
$('exemplo').addEventListener('click', () =>
  fetch('dados/exemplo.csv').then((r) => r.text()).then((t) => carregarTexto(t, 'dados fictícios de exemplo')));

// Se existir dados/lancamentos.csv ao lado do index.html (uso local ou repositório privado), carrega sozinho.
fetch('dados/lancamentos.csv').then((r) => (r.ok ? r.text() : null)).then((t) => t && carregarTexto(t, 'dados/lancamentos.csv')).catch(() => {});

// ---------- Cálculos ----------
const fora = (r) => FORA_GRUPOS.includes(r.grupo) || FORA_CATEGORIAS.includes(r.categoria);
const filtrar = () => LINHAS.filter((r) => !fora(r) &&
  (!filtros.de || r.mes >= filtros.de) && (!filtros.ate || r.mes <= filtros.ate) &&
  (!filtros.empresa || r.empresa === filtros.empresa) && (!filtros.projeto || r.projeto === filtros.projeto) &&
  (!filtros.centro || r.centro_custo === filtros.centro));

function somar(rows, chave) {
  const m = new Map();
  for (const r of rows) {
    const k = chave(r);
    const a = m.get(k) || { ...r, receitas: 0, despesas: 0 };
    if (r.tipo === 'Receita') a.receitas += r.valor; else if (r.tipo === 'Despesa') a.despesas += r.valor;
    m.set(k, a);
  }
  return [...m.values()].map((a) => {
    const receitas = Math.round(a.receitas), despesas = Math.round(a.despesas), lucro = receitas - despesas;
    return { ...a, receitas, despesas, lucro, margem: receitas ? Math.round((lucro / receitas) * 1000) / 10 : null };
  });
}

// ---------- Desenho ----------
function opcoes(id, todos, valores, param, rotulo) {
  const sel = $(id);
  sel.replaceChildren(new Option(todos, ''), ...valores.map((v) => new Option(rotulo ? rotulo(v) : v, v)));
  sel.value = valores.includes(filtros[param]) ? filtros[param] : '';
  sel.onchange = () => { filtros[param] = sel.value; if (param === 'empresa') filtros.projeto = ''; desenhar(); };
}
const unicos = (rows, k) => [...new Set(rows.map((r) => r[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

function tooltip(el) {
  const t = document.createElement('div'); t.className = 'bb-tip'; t.hidden = true; el.appendChild(t);
  return {
    show(ev, linhas) {
      t.replaceChildren(...linhas.map((s) => { const d = document.createElement('div'); d.textContent = s; return d; }));
      t.hidden = false;
      const r = el.getBoundingClientRect();
      t.style.left = Math.max(0, Math.min(ev.clientX - r.left + 12, r.width - t.offsetWidth - 4)) + 'px';
      t.style.top = ev.clientY - r.top + 12 + 'px';
    },
    hide() { t.hidden = true; },
  };
}
function vazio(el) { const m = document.createElement('div'); m.className = 'bb-msg'; m.textContent = 'Nenhum lançamento para os filtros escolhidos.'; el.replaceChildren(m); }

function graficoMensal(el, rows) {
  el.replaceChildren();
  if (!rows.length) return vazio(el);
  const W = el.clientWidth || 600, H = 260, mt = 10, mb = 26, mr = 8;
  const svg = d3.select(el).append('svg').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`)
    .attr('role', 'img').attr('aria-label', 'Receitas, despesas e lucro por mês');
  const lo = Math.min(0, d3.min(rows, (r) => r.lucro)), hi = d3.max(rows, (r) => Math.max(r.receitas, r.despesas, r.lucro));
  const y = d3.scaleLinear().domain([lo, hi]).nice().range([H - mb, mt]);
  const ticks = W < 450 ? 4 : 5;
  const gy = svg.append('g').call(d3.axisLeft(y).ticks(ticks).tickSize(0).tickFormat((v) => BRLc.format(v)));
  gy.select('.domain').remove();
  let ml = 0; gy.selectAll('text').each(function () { ml = Math.max(ml, this.getComputedTextLength()); });
  ml += 10; gy.attr('transform', `translate(${ml - 4},0)`);
  svg.insert('g', ':first-child').selectAll('line').data(y.ticks(ticks)).join('line')
    .attr('x1', ml).attr('x2', W - mr).attr('y1', (v) => y(v)).attr('y2', (v) => y(v))
    .style('stroke', (v) => (v === 0 ? 'var(--axis)' : 'var(--grid)'));
  const x0 = d3.scaleBand().domain(rows.map((r) => r.mes)).range([ml, W - mr]).paddingInner(0.25).paddingOuter(0.1);
  const x1 = d3.scaleBand().domain(['receitas', 'despesas']).range([0, x0.bandwidth()]).padding(0.08);
  const cada = Math.ceil(rows.length / Math.max(1, Math.floor((W - ml) / 52)));
  svg.append('g').attr('transform', `translate(0,${H - mb + 4})`)
    .call(d3.axisBottom(x0).tickSize(0).tickFormat((m, i) => (i % cada ? '' : nomeMes(m)))).select('.domain').remove();
  for (const [k, ci] of [['receitas', 0], ['despesas', 1]]) {
    svg.append('g').selectAll('rect').data(rows).join('rect')
      .attr('x', (r) => x0(r.mes) + x1(k)).attr('width', x1.bandwidth())
      .attr('y', (r) => y(Math.max(0, r[k]))).attr('height', (r) => Math.abs(y(r[k]) - y(0)))
      .attr('rx', Math.min(3, x1.bandwidth() / 3)).style('fill', cor(ci));
  }
  const meio = (r) => x0(r.mes) + x0.bandwidth() / 2;
  svg.append('path').datum(rows).attr('d', d3.line().x(meio).y((r) => y(r.lucro)))
    .style('fill', 'none').style('stroke', cor(2)).style('stroke-width', 2);
  svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', meio).attr('cy', (r) => y(r.lucro)).attr('r', 4)
    .style('fill', cor(2)).style('stroke', 'var(--panel)').style('stroke-width', 2);
  const tip = tooltip(el);
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', (r) => x0(r.mes) - (x0.step() * x0.paddingInner()) / 2).attr('width', x0.step())
    .attr('y', mt).attr('height', H - mt - mb).style('fill', 'transparent')
    .on('pointermove', (ev, r) => tip.show(ev, [nomeMes(r.mes), 'Receitas: ' + BRL.format(r.receitas), 'Despesas: ' + BRL.format(r.despesas), 'Lucro: ' + BRL.format(r.lucro)]))
    .on('pointerleave', () => tip.hide());
}

function barras(el, rows, o) {
  el.replaceChildren();
  if (!rows.length) return vazio(el);
  const W = el.clientWidth || 600, bh = 22, gap = 10, H = rows.length * (bh + gap) + 4;
  const svg = d3.select(el).append('svg').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', o.aria);
  const labels = svg.append('g').selectAll('text').data(rows).join('text')
    .attr('y', (r, i) => i * (bh + gap) + bh / 2).attr('dy', '0.35em').text((r) => r[o.rotulo]);
  let lw = 0; labels.each(function () { lw = Math.max(lw, this.getComputedTextLength()); });
  lw = Math.min(lw + 12, W * 0.4);
  const lo = Math.min(0, d3.min(rows, (r) => r[o.valor])), hi = Math.max(0, d3.max(rows, (r) => r[o.valor]));
  const x = d3.scaleLinear().domain([lo, hi || 1]).range([lw, Math.max(lw + 40, W - 130)]);
  svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', H).style('stroke', 'var(--axis)');
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', (r) => Math.min(x(0), x(r[o.valor]))).attr('width', (r) => Math.max(1, Math.abs(x(r[o.valor]) - x(0))))
    .attr('y', (r, i) => i * (bh + gap)).attr('height', bh).attr('rx', 3)
    .style('fill', (r) => (r[o.valor] < 0 ? 'var(--bad)' : cor(o.cor)));
  svg.append('g').selectAll('text').data(rows).join('text').attr('class', 'bb-val')
    .attr('x', (r) => Math.max(x(0), x(r[o.valor])) + 6).attr('y', (r, i) => i * (bh + gap) + bh / 2).attr('dy', '0.35em').text(o.texto);
  const tip = tooltip(el);
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', 0).attr('width', W).attr('y', (r, i) => i * (bh + gap) - gap / 2).attr('height', bh + gap).style('fill', 'transparent')
    .on('pointermove', (ev, r) => tip.show(ev, o.tip(r))).on('pointerleave', () => tip.hide());
}

function tabela(id, rows, cols) {
  const tb = $(id);
  tb.replaceChildren();
  if (!rows.length) { const td = tb.insertRow().insertCell(); td.colSpan = cols.length; td.className = 'bb-msg'; td.textContent = 'Nenhum lançamento para os filtros escolhidos.'; return; }
  for (const r of rows) {
    const tr = tb.insertRow();
    for (const c of cols) {
      const td = tr.insertCell();
      td.textContent = c.fmt ? c.fmt(r[c.f]) : r[c.f];
      if (c.num) td.className = 'bb-num';
      if (c.f === 'lucro' && r[c.f] < 0) td.classList.add('bb-neg');
    }
  }
}

function desenhar() {
  const meses = unicos(LINHAS, 'mes');
  opcoes('f-de', 'Início', meses, 'de', nomeMes);
  opcoes('f-ate', 'Fim', meses, 'ate', nomeMes);
  opcoes('f-empresa', 'Todas', unicos(LINHAS, 'empresa'), 'empresa');
  opcoes('f-projeto', 'Todos', unicos(filtros.empresa ? LINHAS.filter((r) => r.empresa === filtros.empresa) : LINHAS, 'projeto'), 'projeto');
  opcoes('f-centro', 'Todos', unicos(LINHAS, 'centro_custo'), 'centro');

  const f = filtrar();
  const [t] = somar(f, () => 'total');
  const tot = t || { receitas: 0, despesas: 0, lucro: 0, margem: null };
  $('k-receitas').textContent = BRL.format(tot.receitas);
  $('k-despesas').textContent = BRL.format(tot.despesas);
  $('k-lucro').textContent = BRL.format(tot.lucro);
  $('k-lucro').classList.toggle('bb-neg', tot.lucro < 0);
  $('k-margem').textContent = pct(tot.margem);
  $('t-lucro').textContent = BRL.format(tot.lucro);
  $('t-margem').textContent = pct(tot.margem);

  const empresas = somar(f, (r) => r.empresa).sort((a, b) => b.lucro - a.lucro);
  $('t-emp').textContent = empresas[0] ? empresas[0].empresa : '—';
  $('t-emp-lucro').textContent = empresas[0] ? BRL.format(empresas[0].lucro) : '—';

  graficoMensal($('g-mensal'), somar(f, (r) => r.mes).sort((a, b) => a.mes.localeCompare(b.mes)));
  barras($('g-empresa'), empresas, {
    rotulo: 'empresa', valor: 'lucro', cor: 0, aria: 'Lucro por empresa', texto: (r) => BRLc.format(r.lucro),
    tip: (r) => [r.empresa, 'Receitas: ' + BRL.format(r.receitas), 'Despesas: ' + BRL.format(r.despesas), 'Lucro: ' + BRL.format(r.lucro), 'Margem: ' + pct(r.margem)],
  });
  const brl = (v) => BRL.format(v);
  tabela('tb-empresa', empresas, [{ f: 'empresa' }, { f: 'receitas', num: 1, fmt: brl }, { f: 'despesas', num: 1, fmt: brl }, { f: 'lucro', num: 1, fmt: brl }, { f: 'margem', num: 1, fmt: pct }]);
  tabela('tb-projeto', somar(f, (r) => r.empresa + '|' + r.projeto).sort((a, b) => b.lucro - a.lucro),
    [{ f: 'projeto' }, { f: 'empresa' }, { f: 'receitas', num: 1, fmt: brl }, { f: 'despesas', num: 1, fmt: brl }, { f: 'lucro', num: 1, fmt: brl }, { f: 'margem', num: 1, fmt: pct }]);

  const grupos = new Map();
  for (const r of f) { const k = r.tipo + '|' + r.grupo; const a = grupos.get(k) || { tipo: r.tipo, grupo: r.grupo, valor: 0 }; a.valor += r.valor; grupos.set(k, a); }
  const g = [...grupos.values()].map((a) => ({ ...a, valor: Math.round(a.valor) }));
  const totTipo = {}; g.forEach((r) => (totTipo[r.tipo] = (totTipo[r.tipo] || 0) + r.valor));
  g.forEach((r) => (r.participacao = totTipo[r.tipo] ? Math.round((r.valor / totTipo[r.tipo]) * 1000) / 10 : 0));
  g.sort((a, b) => (a.tipo === b.tipo ? b.valor - a.valor : a.tipo === 'Receita' ? -1 : 1));
  tabela('tb-grupo', g, [{ f: 'tipo' }, { f: 'grupo' }, { f: 'valor', num: 1, fmt: brl }, { f: 'participacao', num: 1, fmt: pct }]);

  const centros = somar(f, (r) => r.centro_custo).filter((a) => a.despesas > 0);
  const totDesp = centros.reduce((s, a) => s + a.despesas, 0);
  centros.forEach((a) => (a.participacao = totDesp ? Math.round((a.despesas / totDesp) * 1000) / 10 : 0));
  centros.sort((a, b) => b.despesas - a.despesas);
  barras($('g-centro'), centros, {
    rotulo: 'centro_custo', valor: 'despesas', cor: 1, aria: 'Despesas por centro de custo',
    texto: (r) => BRLc.format(r.despesas) + ' · ' + pct(r.participacao),
    tip: (r) => [r.centro_custo, 'Despesas: ' + BRL.format(r.despesas), 'Participação: ' + pct(r.participacao)],
  });
}

$('limpar').addEventListener('click', () => { Object.keys(filtros).forEach((k) => (filtros[k] = '')); desenhar(); });
let espera; window.addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => LINHAS.length && desenhar(), 150); });
