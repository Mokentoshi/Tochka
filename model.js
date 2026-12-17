export const products = [
  { id: 'coffee', name: 'Кофе зерновой', category: 'Напитки', icon: '☕', cost: 170, price: 320, stock: 18, demand: 5 },
  { id: 'bread', name: 'Ремесленный хлеб', category: 'Выпечка', icon: '🥖', cost: 65, price: 125, stock: 14, demand: 6 },
  { id: 'milk', name: 'Молоко 3,2%', category: 'Молочные', icon: '🥛', cost: 58, price: 105, stock: 16, demand: 5 },
  { id: 'apple', name: 'Яблоки', category: 'Фрукты', icon: '🍎', cost: 55, price: 110, stock: 20, demand: 4 },
  { id: 'tea', name: 'Чай травяной', category: 'Напитки', icon: '🍵', cost: 95, price: 185, stock: 12, demand: 3 },
  { id: 'cookie', name: 'Овсяное печенье', category: 'Выпечка', icon: '🍪', cost: 52, price: 99, stock: 15, demand: 4 },
];

export const stages = [
  { name: 'Ларёк', cost: 0, target: 0, funding: 0 },
  { name: 'Магазин', cost: 5000, target: 3500, funding: 0 },
  { name: 'Торговая сеть', cost: 18000, target: 18000, funding: 7500 },
];

export const types = {
  capital: 'Стартовый капитал', stock: 'Начальный запас', buy: 'Поставка', sell: 'Продажа',
  draw: 'Вывод', expand: 'Расширение', transfer: 'Средства на открытие',
};

const catalog = Object.fromEntries(products.map(product => [product.id, product]));
const positiveInt = value => Number.isSafeInteger(value) && value > 0;
const limit = (value, min, max) => Math.min(max, Math.max(min, value));

function makeStore(id, name) {
  return {
    id, name, cash: 0, stock: Object.fromEntries(products.map(p => [p.id, 0])),
    prices: Object.fromEntries(products.map(p => [p.id, p.price])),
    forecasts: Object.fromEntries(products.map(p => [p.id, { value: p.demand, samples: 0 }])),
    rule: { enabled: false, threshold: 5, quantity: 24 },
  };
}

function record(state, store, type, cashDelta, product = null, stockDelta = 0, origin = 'Вручную') {
  const cash = store.cash + cashDelta;
  const stock = product === null ? null : store.stock[product] + stockDelta;
  if (!Number.isSafeInteger(cash) || cash < 0 ||
      (stock !== null && (!Number.isSafeInteger(stock) || stock < 0))) {
    throw new Error('Операция превышает допустимый диапазон.');
  }
  store.cash = cash;
  if (product !== null) store.stock[product] = stock;
  state.operations.push({
    id: state.operations.length + 1, day: state.day, store: store.id, type, product,
    quantity: Math.abs(stockDelta), stockDelta, stock, cashDelta, cash, origin,
    unitPrice: stockDelta ? Math.abs(cashDelta / stockDelta) : null,
  });
}

export function newGame() {
  const store = makeStore('market', 'У рынка');
  const state = { version: 1, day: 1, stage: 0, stores: [store], operations: [], events: [], seed: 136811 };
  record(state, store, 'capital', 12000, null, 0, 'Старт');
  for (const product of products) record(state, store, 'stock', 0, product.id, product.stock, 'Старт');
  return state;
}

export function trade(state, store, { type, product, quantity, origin = 'Вручную' }) {
  if (!Object.hasOwn(catalog, product) ||
      !positiveInt(quantity) || quantity > 999 || !['buy', 'sell'].includes(type)) {
    throw new Error('Выберите товар и укажите целое количество от 1 до 999.');
  }
  if (type === 'buy') {
    const amount = quantity * catalog[product].cost;
    if (store.cash < amount) throw new Error('В кассе не хватает денег на всю поставку.');
    record(state, store, type, -amount, product, quantity, origin);
  } else {
    if (store.stock[product] < quantity) throw new Error('На складе не хватает товара для продажи.');
    record(state, store, type, quantity * store.prices[product], product, -quantity, origin);
  }
}

export function setPrice(store, product, price) {
  if (!Object.hasOwn(catalog, product) || !positiveInt(price) || price > 99999) {
    throw new Error('Укажите цену от 1 до 99 999 ₽.');
  }
  store.prices[product] = price;
}

export function withdraw(state, store, amount) {
  if (!positiveInt(amount) || amount > store.cash) {
    throw new Error('Укажите целую сумму в пределах остатка кассы.');
  }
  record(state, store, 'draw', -amount);
}

export function configure(store, { enabled, threshold, quantity }) {
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 999 ||
      !positiveInt(quantity) || quantity > 999) {
    throw new Error('Порог должен быть от 0 до 999, партия — от 1 до 999.');
  }
  store.rule = { enabled: Boolean(enabled), threshold, quantity };
}

export function totals(operations) {
  const result = { revenue: 0, supplies: 0, expansion: 0, withdrawn: 0, capital: 0, transfers: 0, cash: 0 };
  for (const op of operations) {
    result.cash += op.cashDelta;
    if (op.type === 'sell') result.revenue += op.cashDelta;
    if (op.type === 'buy') result.supplies -= op.cashDelta;
    if (op.type === 'expand') result.expansion -= op.cashDelta;
    if (op.type === 'draw') result.withdrawn -= op.cashDelta;
    if (op.type === 'capital') result.capital += op.cashDelta;
    if (op.type === 'transfer') result.transfers += op.cashDelta;
  }
  return { ...result, expenses: result.supplies + result.expansion, result: result.revenue - result.supplies - result.expansion };
}

export function nextStage(state) {
  const next = stages[state.stage + 1];
  if (!next) return null;
  const { revenue } = totals(state.operations);
  return { ...next, revenue, ready: revenue >= next.target && state.stores[0].cash >= next.cost + next.funding };
}

export function expand(state) {
  const next = nextStage(state);
  if (!next?.ready) throw new Error('Сначала выполните условия расширения.');
  const main = state.stores[0];
  record(state, main, 'expand', -next.cost, null, 0, 'Развитие');
  state.stage += 1;
  if (state.stage === 2) {
    const branch = makeStore('station', 'У вокзала');
    state.stores.push(branch);
    record(state, main, 'transfer', -next.funding, null, 0, 'Развитие');
    record(state, branch, 'transfer', next.funding, null, 0, 'Развитие');
  }
}

export function resetForecast(store) {
  for (const product of products) store.forecasts[product.id] = { value: product.demand, samples: 0 };
}

function random(state) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return state.seed / 4294967296;
}

function reorder(state, store, product) {
  const { enabled, threshold, quantity } = store.rule;
  const before = store.stock[product.id];
  if (!enabled || before > threshold) return;
  const cost = quantity * product.cost;
  const success = store.cash >= cost;
  if (success) trade(state, store, { type: 'buy', product: product.id, quantity, origin: 'Автозаказ' });
  return { kind: 'order', day: state.day, store: store.id, product: product.id, before, after: store.stock[product.id], cost, success };
}

export function simulate(state, days) {
  if (!positiveInt(days) || days > 30) throw new Error('Выберите от 1 до 30 дней.');
  for (let offset = 0; offset < days; offset += 1) {
    for (const store of state.stores) {
      for (const product of products) {
        const order = reorder(state, store, product);
        if (order) state.events.push(order);
        const forecast = store.forecasts[product.id];
        const scale = 1 + state.stage * 0.18;
        const noise = Math.round(random(state) * 4) - 2;
        const priceFactor = limit(product.price / store.prices[product.id], 0.35, 1.65);
        const requests = limit(Math.round(forecast.value * scale * priceFactor + noise), 0, 60);
        const available = store.stock[product.id];
        const sales = Math.min(requests, available);
        for (let unit = 0; unit < sales; unit += 1) {
          trade(state, store, { type: 'sell', product: product.id, quantity: 1, origin: 'Покупатель' });
        }
        const previous = forecast.value;
        const shortage = sales < requests || available === 0;
        if (!shortage) {
          const observed = sales / (scale * priceFactor);
          forecast.value = Math.round(limit(previous * 0.75 + observed * 0.25, 1, 24) * 100) / 100;
          forecast.samples += 1;
        }
        state.events.push({
          kind: 'forecast', day: state.day, store: store.id, product: product.id,
          sales, requests, previous, current: forecast.value, shortage,
        });
      }
    }
    state.day += 1;
  }
  state.events = state.events.slice(-1500);
}
