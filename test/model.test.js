import assert from 'node:assert/strict';
import test from 'node:test';
import { configure, expand, newGame, nextStage, products, resetForecast, setPrice, simulate, totals, trade, withdraw } from '../model.js';

function reconcile(state) {
  for (const shop of state.stores) {
    const operations = state.operations.filter(op => op.store === shop.id);
    let cash = 0;
    const stocks = Object.fromEntries(products.map(p => [p.id, 0]));
    for (const op of operations) {
      cash += op.cashDelta;
      assert.equal(cash, op.cash);
      assert.ok(cash >= 0);
      if (op.product) {
        stocks[op.product] += op.stockDelta;
        assert.equal(stocks[op.product], op.stock);
        assert.ok(op.stock >= 0);
      }
    }
    assert.deepEqual(stocks, shop.stock);
    assert.equal(cash, shop.cash);
    assert.equal(cash, totals(operations).cash);
  }
}

test('закупка, продажа, новая цена и вывод сходятся с кассой и остатками', () => {
  const game = newGame();
  const shop = game.stores[0];
  trade(game, shop, { type: 'buy', product: 'coffee', quantity: 3 });
  setPrice(shop, 'coffee', 330);
  trade(game, shop, { type: 'sell', product: 'coffee', quantity: 2 });
  withdraw(game, shop, 500);
  assert.equal(shop.stock.coffee, 19);
  assert.equal(shop.cash, 11650);
  const { revenue, expenses, withdrawn, result } = totals(game.operations);
  assert.deepEqual({ revenue, expenses, withdrawn, result }, { revenue: 660, expenses: 510, withdrawn: 500, result: 150 });
  reconcile(game);
});

test('нехватка денег или товара не изменяет состояние', () => {
  const game = newGame();
  const shop = game.stores[0];
  const before = structuredClone(game);
  assert.throws(() => trade(game, shop, { type: 'buy', product: 'coffee', quantity: 999 }), /не хватает денег/);
  assert.throws(() => trade(game, shop, { type: 'sell', product: 'coffee', quantity: 19 }), /не хватает товара/);
  assert.throws(() => withdraw(game, shop, 12001), /остатка кассы/);
  assert.throws(() => expand(game), /условия/);
  assert.deepEqual(game, before);
});

test('автозаказ, сотни покупок, рост до сети и раздельные кассы', () => {
  const game = newGame();
  const shop = game.stores[0];
  configure(shop, { enabled: true, threshold: 8, quantity: 24 });
  simulate(game, 7);
  assert.ok(nextStage(game).ready);
  expand(game);
  simulate(game, 30);
  assert.ok(game.operations.length > 300);
  assert.ok(game.operations.some(op => op.origin === 'Автозаказ'));
  assert.ok(nextStage(game).ready);
  expand(game);
  const branch = game.stores[1];
  assert.equal(branch.cash, 7500);
  assert.equal(totals(game.operations).transfers, 0);
  trade(game, branch, { type: 'buy', product: 'tea', quantity: 10 });
  simulate(game, 2);
  assert.ok(game.operations.some(op => op.store === branch.id && op.type === 'sell'));
  reconcile(game);
});

test('при отказе автозаказа и дефиците нет ложного сигнала продаж', () => {
  const game = newGame();
  const shop = game.stores[0];
  trade(game, shop, { type: 'sell', product: 'coffee', quantity: 18 });
  withdraw(game, shop, shop.cash);
  configure(shop, { enabled: true, threshold: 0, quantity: 999 });
  simulate(game, 1);
  const order = game.events.find(ev => ev.kind === 'order' && ev.product === 'coffee');
  assert.equal(order.success, false);
  assert.equal(shop.stock.coffee, 0);
  const forecast = game.events.find(ev => ev.kind === 'forecast' && ev.product === 'coffee');
  assert.equal(forecast.shortage, true);
  assert.equal(shop.forecasts.coffee.samples, 0);
  reconcile(game);
});

test('параметры адаптации переживают сериализацию, сброс сохраняет проведённые операции', () => {
  const game = newGame();
  simulate(game, 2);
  assert.ok(products.some(p => game.stores[0].forecasts[p.id].value !== p.demand));
  const restored = JSON.parse(JSON.stringify(game));
  assert.deepEqual(restored, game);
  resetForecast(restored.stores[0]);
  assert.deepEqual(restored.operations, game.operations);
  for (const p of products) {
    assert.deepEqual(restored.stores[0].forecasts[p.id], { value: p.demand, samples: 0 });
  }
});
