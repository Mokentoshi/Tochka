import { products, stages, types, newGame, trade, setPrice, withdraw, configure, totals, nextStage, expand, resetForecast, simulate } from './model.js';

const key = 'tochka-retail-v1';
const select = document.querySelector('#store');
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const form = document.querySelector('#action-form');
const error = document.querySelector('#form-error');
const formatter = new Intl.NumberFormat('ru-RU');
const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const rub = value => `${formatter.format(value)} ₽`;
const signed = value => `${value > 0 ? '+' : ''}${rub(value)}`;
const productName = id => products.find(product => product.id === id)?.name ?? '—';
const options = products.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
const pageSize = 12;

let loadWarning = '';
function load() {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (stored?.version === 1 && stored.stores?.length && Array.isArray(stored.operations)) return stored;
    if (stored) loadWarning = 'Формат сохранения не поддерживается. Открыта новая игра.';
  } catch {
    loadWarning = 'Сохранение недоступно. Открыта новая игра.';
  }
  return newGame();
}

let state = load();
let activeStore = state.stores[0].id;
let tab = 'overview';
let page = 1;
let lastAction;
let toastTimer;
const filters = { inventory: '', category: '', ledger: '', type: '', period: 0 };
const store = () => state.stores.find(item => item.id === activeStore);

function notify(message) {
  const notice = document.querySelector('#notice');
  notice.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { notice.textContent = ''; }, 4500);
}

function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    notify('Хранилище браузера недоступно или переполнено. Изменения действуют до закрытия страницы.');
    return false;
  }
}

function action(label, name, style = 'secondary') {
  return `<button class="button ${style}" type="button" data-action="${name}">${label}</button>`;
}

function section(title, content, description = '') {
  return `<section class="panel"><div class="panel-head"><h2>${title}</h2>${description ? `<p>${description}</p>` : ''}</div>${content}</section>`;
}

function metrics() {
  const summary = totals(state.operations.filter(op => op.store === activeStore));
  const amount = Object.values(store().stock).reduce((sum, stock) => sum + stock, 0);
  const cards = [
    ['Касса', rub(store().cash), 'Доступно для закупок', '₽', 'cash'],
    ['Выручка', rub(summary.revenue), 'За всё время', '↗', 'revenue'],
    ['Расходы', rub(summary.expenses), 'Поставки и расширение', '↘', 'expense'],
    ['Остаток', `${formatter.format(amount)} шт.`, 'По всем товарам', '▤', 'stock'],
  ];
  return `<div class="metrics">${cards.map(([label, value, note, icon, variant]) =>
    `<article class="metric metric-${variant}"><div><span>${label}</span><b aria-hidden="true">${icon}</b></div><strong>${value}</strong><small>${note}</small></article>`).join('')}</div>`;
}

function scene() {
  return `<div class="scene stage-${state.stage}" aria-hidden="true">
    <div class="sun"></div><div class="skyline"></div><div class="ground"></div>
    <div class="tree tree-left"></div><div class="tree tree-right"></div>
    <div class="shop"><div class="roof"></div><div class="shop-sign">ТОЧКА</div><div class="awning"></div>
      <div class="shop-window"><i></i><i></i><i></i></div><div class="door"></div><div class="step"></div></div>
    <div class="crate">● ● ●</div><div class="customer"><i></i></div>
  </div>`;
}

function overview() {
  const next = nextStage(state);
  const bar = next ? Math.min(100, 100 * next.revenue / next.target) : 100;
  const progress = `<ol class="stage-track">${stages.map((s, index) =>
    `<li ${index === state.stage ? 'aria-current="step"' : ''} class="${index < state.stage ? 'reached' : ''}"><i aria-hidden="true">${index < state.stage ? '✓' : index + 1}</i><span>${s.name}</span></li>`).join('')}</ol>
    ${next ? `<div class="progress-label"><strong>Следующий этап · ${next.name}</strong><span>${rub(next.revenue)} / ${rub(next.target)}</span></div>
      <progress value="${bar}" max="100" aria-label="Прогресс по выручке"></progress>
      <p class="muted">Учитывается выручка всех точек. В кассе «У рынка» нужно ${rub(next.cost + next.funding)}${next.funding ? `, включая ${rub(next.funding)} для новой точки` : ' на переход'}.</p>
      <p class="muted">${state.stage === 0 ? 'Выше базовый поток покупателей.' : 'Вторая точка с собственной кассой, товарами и правилами.'}</p>
      <button class="button secondary" type="button" data-action="expand" ${next.ready ? '' : 'disabled'}>Расширить бизнес</button>`
    : '<p class="muted">Обе точки открыты. Переключайтесь между ними в верхней панели.</p>'}`;
  const activity = state.operations.filter(op => op.store === activeStore).slice(-5).reverse();
  return `<section class="hero"><div class="hero-content"><span class="day"><i></i> День ${state.day} · ${stages[state.stage].name}</span>
    <h1>Точка «${store().name}»</h1><p>Пополняйте полки, обслуживайте покупателей и развивайте свой магазин.</p>
    <div class="buttons">${action('＋ Поставка', 'buy', 'primary')}${action('Продажа', 'sell')}${action('▶ Играть дни', 'simulate')}</div>
    </div>${scene()}</section>
    ${metrics()}
    <div class="overview-grid">
      ${section('Развитие бизнеса', progress)}
      ${section('Последние операции', `<div class="activity">${activity.map(op => `<div><span><strong>${types[op.type]}</strong><small>${op.product ? productName(op.product) + ' · ' : ''}день ${op.day}</small></span><b class="${op.cashDelta > 0 ? 'positive' : ''}">${signed(op.cashDelta)}</b></div>`).join('') || '<p class="muted">Здесь появятся операции новой точки.</p>'}</div><a class="sub-link" href="#ledger">Открыть журнал →</a>`)}
    </div>`;
}

function table(head, rows, empty) {
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="Таблица"><table><thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('') || `<tr><td class="empty" colspan="${head.length}">${empty}</td></tr>`}</tbody></table></div>`;
}

function inventoryRows() {
  const shop = store();
  const query = filters.inventory.trim().toLowerCase();
  return table(['Товар', 'Категория', 'Остаток', 'Закупка', 'Цена продажи', ''], products
    .filter(p => p.name.toLowerCase().includes(query) && (!filters.category || p.category === filters.category))
    .map(p => `<tr><td><span class="product-icon" aria-hidden="true">${p.icon}</span><strong>${p.name}</strong></td><td>${p.category}</td>
    <td><span class="stock ${shop.stock[p.id] <= shop.rule.threshold ? 'low' : ''}">${shop.stock[p.id]} шт.</span></td>
    <td>${rub(p.cost)}</td><td>${rub(shop.prices[p.id])}</td><td><button class="text-button" type="button" data-action="price" data-product="${p.id}" aria-label="Изменить цену: ${p.name}">Изменить</button></td></tr>`), 'По этому запросу товаров нет.');
}

function inventory() {
  return `<div class="page-head"><div><h1>Товары</h1><p>Остатки и цены точки «${store().name}».</p></div><div class="buttons">${action('＋ Поставка', 'buy', 'primary')}${action('Продажа', 'sell')}</div></div>
  <section class="panel"><div class="filters"><label>Поиск товара<input type="search" data-filter="inventory" placeholder="Например, кофе"></label>
  <label>Категория<select data-filter="category"><option value="">Все категории</option>${[...new Set(products.map(p => p.category))].map(c => `<option>${c}</option>`).join('')}</select></label></div>
  <div id="results">${inventoryRows()}</div></section>`;
}

function ledgerRows() {
  const query = filters.ledger.trim().toLowerCase();
  const start = filters.period ? Math.max(1, state.day - filters.period) : 1;
  const periodOps = state.operations.filter(op => op.store === activeStore && op.day >= start);
  const opening = totals(state.operations.filter(op => op.store === activeStore && op.day < start)).cash;
  const found = periodOps.filter(op => (!filters.type || op.type === filters.type) &&
    [productName(op.product), types[op.type], op.origin, String(op.id)].some(value => value.toLowerCase().includes(query)));
  const pages = Math.max(1, Math.ceil(found.length / pageSize));
  page = Math.min(page, pages);
  const summary = totals(periodOps);
  const filteredCash = totals(found).cash;
  const rows = found.slice().reverse().slice((page - 1) * pageSize, page * pageSize).map(op =>
    `<tr><td>#${op.id}</td><td>${op.day}</td><td><strong>${types[op.type]}</strong><small class="row-sub">${op.origin}</small></td>
    <td>${productName(op.product)}${op.product ? `<small class="row-sub">${op.unitPrice !== null ? rub(op.unitPrice) + ' / шт.' : ''}</small>` : ''}</td>
    <td>${op.stockDelta > 0 ? '+' : ''}${op.stockDelta || '—'}${op.stock === null ? '' : `<small class="row-sub">→ ${op.stock} шт.</small>`}</td>
    <td class="${op.cashDelta > 0 ? 'positive' : ''}">${signed(op.cashDelta)}</td><td>${rub(op.cash)}</td></tr>`);
  const figures = [['Касса на начало', opening], ['Выручка', summary.revenue], ['Поставки', summary.supplies],
    ['Расширение', summary.expansion], ['Вывод игроку', summary.withdrawn], ['Капитал', summary.capital],
    ['Переводы', summary.transfers], ['Касса на конец', opening + summary.cash], ['Денежный результат', summary.result]];
  return `<div class="ledger-summary">${figures.map(([label, value]) => `<div><span>${label}</span><strong>${rub(value)}</strong></div>`).join('')}</div>
    <p class="ledger-note">Денежный результат = выручка − поставки − расширение. Касса на конец = касса на начало + результат + капитал + переводы − вывод.</p>
    ${table(['№', 'День', 'Тип', 'Товар', 'Запас', 'Изменение денег', 'Касса после'], rows, 'Подходящих операций нет.')}
    <div class="pager"><span>${found.length} операций · изменение кассы по найденным записям ${signed(filteredCash)}</span><div>
    <button class="button secondary" data-page="-1" aria-label="Предыдущая страница" ${page === 1 ? 'disabled' : ''}>←</button><span>${page} / ${pages}</span>
    <button class="button secondary" data-page="1" aria-label="Следующая страница" ${page === pages ? 'disabled' : ''}>→</button></div></div>`;
}

function ledger() {
  return `<div class="page-head"><div><h1>Операции</h1><p>Журнал кассы и склада точки «${store().name}».</p></div><div class="buttons">${action('Вывести деньги', 'draw')}${action('Играть дни', 'simulate', 'primary')}</div></div>
    <section class="panel"><div class="filters"><label>Поиск операций<input type="search" data-filter="ledger" placeholder="Товар, номер или источник"></label>
    <label>Тип<select data-filter="type"><option value="">Все операции</option>${Object.entries(types).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
    <label>Период<select data-filter="period"><option value="0">Вся игра</option><option value="1">Текущий день и предыдущий</option><option value="7">Текущий день и 7 предыдущих</option></select></label></div>
    <div id="results">${ledgerRows()}</div></section>`;
}

function automation() {
  const shop = store();
  const events = state.events.filter(event => event.store === activeStore);
  const orderRows = events.filter(event => event.kind === 'order').slice(-10).reverse();
  const forecastRows = products.map(product => {
    const event = events.findLast(item => item.kind === 'forecast' && item.product === product.id);
    const forecast = shop.forecasts[product.id];
    return `<tr><td><strong>${product.name}</strong></td><td>${product.demand}</td><td>${decimal.format(forecast.value)}</td><td>${forecast.samples}</td>
    <td>${event ? `День ${event.day} · ${event.sales} из ${event.requests} · ${event.shortage ? 'дефицит, без изменения' : `${decimal.format(event.previous)} → ${decimal.format(event.current)}`}` : '—'}</td></tr>`;
  });
  return `<div class="page-head"><div><h1>Автоматизация</h1><p>Закупки и прогноз спроса точки «${shop.name}».</p></div>${action('▶ Играть дни', 'simulate', 'primary')}</div>
    <div class="automation-grid">
    ${section('Автозаказ', `<form id="rule-form" class="rule-form"><label class="check"><input name="enabled" type="checkbox" ${shop.rule.enabled ? 'checked' : ''}> Включить автозаказ</label>
    <div class="rule-fields"><label>Порог, шт.<input name="threshold" type="number" min="0" max="999" required value="${shop.rule.threshold}"></label>
    <label>Партия, шт.<input name="quantity" type="number" min="1" max="999" required value="${shop.rule.quantity}"></label></div>
    <button class="button primary">Сохранить правило</button></form>`, 'В начале игрового дня каждый товар с остатком на уровне порога или ниже проверяется на заказ. При нехватке средств поставка пропускается.')}
    ${section('Автозаказы за последние дни', `<div class="activity order-log">${orderRows.map(ev => `<div><span><strong>${productName(ev.product)}</strong><small>День ${ev.day} · ${ev.success ? `${ev.before} → ${ev.after} шт.` : 'Не хватило денег'}</small></span><b>${ev.success ? '−' + rub(ev.cost) : 'Нужно ' + rub(ev.cost)}</b></div>`).join('') || '<p class="muted">Попытки заказа появятся после игры с включённым правилом.</p>'}</div>`)}
    </div>
    ${section('Прогноз спроса', `${table(['Товар', 'Старт', 'Сейчас', 'Наблюдений', 'Последний сигнал'], forecastRows, '')}
    <div class="forecast-footer"><p class="muted">В дни без дефицита прогноз на 75% опирается на прежнюю оценку и на 25% — на продажи с поправкой на цену и этап. Новый прогноз меняет спрос будущих дней.</p>${action('Сбросить прогноз', 'resetForecast')}</div>`, 'Оценка спроса в штуках в день при исходной цене и масштабе ларька.')}`;
}

function render() {
  const sectionName = location.hash.slice(1);
  const views = { overview, inventory, ledger, automation };
  tab = Object.hasOwn(views, sectionName) ? sectionName : 'overview';
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#' + tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  select.innerHTML = state.stores.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  select.value = activeStore;
  main.innerHTML = views[tab]() + '<footer><span>Точка · симулятор магазина</span><button type="button" class="text-button" data-action="reset">Начать заново</button></footer>';
  main.querySelectorAll('[data-filter]').forEach(input => { input.value = filters[input.dataset.filter]; });
}

function refreshResults() {
  document.querySelector('#results').innerHTML = tab === 'inventory' ? inventoryRows() : ledgerRows();
}

const quantity = '<label>Количество, шт.<input name="quantity" type="number" min="1" max="999" value="1" required></label>';
const productField = `<label>Товар<select name="product">${options}</select></label>`;
const actions = {
  buy: ['Принять поставку', 'Принять поставку', productField + quantity, 'Поставка принята.'],
  sell: ['Провести продажу', 'Провести продажу', productField + quantity, 'Продажа проведена.'],
  price: ['Изменить цену продажи', 'Сохранить цену', productField + '<label>Новая цена, ₽<input name="price" type="number" min="1" max="99999" required></label>', 'Цена сохранена.'],
  draw: ['Вывести деньги', 'Вывести', '<label>Сумма, ₽<input name="amount" type="number" min="1" required></label>', 'Вывод записан отдельно в журнал.'],
  simulate: ['Сыграть несколько дней', 'Запустить', '<p class="muted">Покупатели посетят все открытые точки. Перед продажами будет проверено правило автозаказа.</p><label>Игровых дней<input name="days" type="number" min="1" max="30" value="7" required></label>', 'Дни сыграны. Журнал и прогноз обновлены.'],
  expand: ['Расширить бизнес', 'Расширить', '', 'Открыт новый этап.'],
  resetForecast: ['Сбросить прогноз', 'Сбросить прогноз', '<p class="muted">Оценки выбранной точки вернутся к стартовым значениям. Журнал продаж сохранится.</p>', 'Прогноз сброшен.'],
  reset: ['Начать новую игру', 'Начать заново', '<p class="muted">Сохранённый прогресс и история операций будут удалены.</p>', 'Новая игра начата.'],
};

function updateTradeHint() {
  const output = document.querySelector('#trade-hint');
  if (!output) return;
  const shop = store();
  const product = products.find(p => p.id === form.elements.product.value);
  const count = Number(form.elements.quantity.value);
  const unit = lastAction === 'buy' ? product.cost : shop.prices[product.id];
  output.textContent = `${rub(unit)} за шт. · ${rub(unit * count)} за партию · в наличии ${shop.stock[product.id]} шт.`;
}

function openAction(button) {
  lastAction = button.dataset.action;
  const [title, confirm, fields] = actions[lastAction];
  const stage = lastAction === 'expand' ? nextStage(state) : null;
  document.querySelector('#dialog-title').textContent = title;
  document.querySelector('#confirm-action').textContent = confirm;
  document.querySelector('#form-fields').innerHTML = fields + (stage
    ? `<p class="muted">Следующий этап — ${stage.name}. Расход на открытие ${rub(stage.cost)}.${stage.funding ? ` В кассу новой точки поступит ${rub(stage.funding)}.` : ''}</p>` : '');
  if (lastAction === 'price') {
    form.elements.product.value = button.dataset.product;
    form.elements.price.value = store().prices[button.dataset.product];
    form.elements.product.addEventListener('change', () => {
      form.elements.price.value = store().prices[form.elements.product.value];
    });
  }
  if (lastAction === 'buy' || lastAction === 'sell') {
    document.querySelector('#form-fields').insertAdjacentHTML('beforeend', '<p class="muted" id="trade-hint"></p>');
    updateTradeHint();
  }
  error.textContent = '';
  dialog.showModal();
}

main.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.action) openAction(button);
  if (button.dataset.page) {
    page += Number(button.dataset.page);
    refreshResults();
    const current = main.querySelector(`[data-page="${button.dataset.page}"]:not(:disabled)`) ??
      main.querySelector('[data-page]:not(:disabled)');
    current?.focus();
  }
});

main.addEventListener('input', ({ target }) => {
  const filter = target.dataset.filter;
  if (!filter) return;
  filters[filter] = filter === 'period' ? Number(target.value) : target.value;
  page = 1;
  refreshResults();
});

main.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.target);
  try {
    configure(store(), { enabled: data.has('enabled'), threshold: Number(data.get('threshold')), quantity: Number(data.get('quantity')) });
    if (save()) notify('Правило сохранено для выбранной точки.');
  } catch (issue) {
    notify(issue.message);
  }
});

form.addEventListener('input', updateTradeHint);
form.addEventListener('click', event => { if (event.target.closest('[data-close]')) dialog.close(); });
form.addEventListener('submit', event => {
  event.preventDefault();
  const shop = store();
  const data = new FormData(form);
  try {
    switch (lastAction) {
      case 'buy': case 'sell': trade(state, shop, { type: lastAction, product: data.get('product'), quantity: Number(data.get('quantity')) }); break;
      case 'draw': withdraw(state, shop, Number(data.get('amount'))); break;
      case 'price': setPrice(shop, data.get('product'), Number(data.get('price'))); break;
      case 'simulate': simulate(state, Number(data.get('days'))); break;
      case 'expand': expand(state); break;
      case 'resetForecast':
        resetForecast(shop);
        state.events = state.events.filter(item => item.kind !== 'forecast' || item.store !== shop.id);
        break;
      case 'reset':
        state = newGame();
        activeStore = state.stores[0].id;
        Object.assign(filters, { inventory: '', category: '', ledger: '', type: '', period: 0 });
        break;
    }
    if (save()) notify(actions[lastAction][3]);
    dialog.close();
    page = 1;
    render();
    main.querySelector(`[data-action="${lastAction}"]:not(:disabled)`)?.focus();
  } catch (issue) {
    error.textContent = issue.message;
  }
});

select.addEventListener('change', () => { activeStore = select.value; page = 1; render(); });
window.addEventListener('hashchange', () => { page = 1; render(); window.scrollTo(0, 0); });
render();
if (loadWarning) notify(loadWarning);
