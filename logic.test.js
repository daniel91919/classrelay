// 跑法：node logic.test.js（沒有輸出錯誤就是全部通過）
const assert = require('node:assert/strict');
const R = require('./logic.js');

// 站的狀態
const st = (bikes, docks, total = 30, active = true) => ({ bikes, docks, total, active });
assert.equal(R.status(st(0, 30)), 'empty');
assert.equal(R.status(st(28, 2)), 'full');
assert.equal(R.status(st(5, 25)), 'low');
assert.equal(R.status(st(15, 15)), 'ok');
assert.equal(R.status(st(15, 15, 30, false)), 'off');

// 示範的下課尖峰：從捷運站補到學校，3 單
const mon1140 = new Date(2026, 11, 14, 11, 40); // 週一 11:40
const demo = R.makeTasks(R.demoStations(), mon1140);
assert.equal(demo.length, 3);
assert.deepEqual(demo.map(t => [t.from.name, t.to.name, t.bikes]), [
  ['捷運士林站(1號出口)', '東吳大學', 11],
  ['捷運士林站(1號出口)', '至善臨溪路口', 17],
  ['捷運士林站(2號出口)', '國立故宮博物院', 9],
]);
assert.deepEqual([demo[0].km, demo[0].reward, demo[0].points], [2.4, 20, 50]);
assert.equal(demo[0].deadline, mon1140.getTime() + 20 * 60000);

// 晚上（12-13 凌晨真的資料）：學校那頭車多、捷運站沒車，任務反過來
const night = R.pick([
  { sno: '500104061', Quantity: 27, available_rent_bikes: 21, available_return_bikes: 4, act: '1', mday: '2026-12-13 00:52:02' },
  { sno: '500104142', Quantity: 22, available_rent_bikes: 12, available_return_bikes: 10, act: '1' },
  { sno: '500104077', Quantity: 48, available_rent_bikes: 9, available_return_bikes: 39, act: '1' },
  { sno: '500104107', Quantity: 60, available_rent_bikes: 6, available_return_bikes: 51, act: '1' },
  { sno: '500104041', Quantity: 30, available_rent_bikes: 0, available_return_bikes: 30, act: '1' },
  { sno: '999', Quantity: 10, available_rent_bikes: 1, available_return_bikes: 9, act: '1' },
]);
assert.equal(night.length, 5);
const back = R.makeTasks(night, mon1140);
assert.deepEqual(back.map(t => [t.from.name, t.to.name, t.bikes]), [
  ['國立故宮博物院', '捷運士林站(2號出口)', 7],
  ['東吳大學', '捷運士林站(1號出口)', 1],
]);

// 怪資料要略過，不能讓畫面壞掉
assert.deepEqual(R.pick(null), []);
assert.equal(R.pick([{ sno: '500104142', Quantity: 'x', available_rent_bikes: 1, available_return_bikes: 1, act: '1' }]).length, 0);
// 停用的站不出任務
const off = R.demoStations().map(s => ({ ...s, active: false }));
assert.equal(R.makeTasks(off, mon1140).length, 0);

// 下課時間
const hm = d => d && `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
assert.equal(hm(R.nextClassEnd(mon1140)), '12:00');
assert.equal(hm(R.nextClassEnd(new Date(2026, 11, 14, 12, 0))), '13:00');
assert.equal(hm(R.nextClassEnd(new Date(2026, 11, 14, 18, 30))), '19:15');
assert.equal(R.nextClassEnd(new Date(2026, 11, 18, 22, 10)), null); // 週五很晚
assert.equal(R.nextClassEnd(new Date(2026, 11, 13, 10, 0)), null);  // 週日

// 一週從星期一算
assert.equal(R.weekKey(new Date(2026, 11, 13, 23, 0)), '2026-12-07');
assert.equal(R.weekKey(new Date(2026, 11, 14, 0, 30)), '2026-12-14');

// 送達：錢、點數、這週公里數；騎滿 10 公里只加碼一次；換週重算
let s = R.newState();
let r = R.complete(s, demo[0], mon1140);
assert.deepEqual([r.state.wallet, r.state.points, r.state.weekKm, r.bonus, r.state.active], [20, 50, 2.4, 0, null]);
s = r.state;
for (let i = 0; i < 3; i++) s = R.complete(s, demo[0], mon1140).state; // 9.6 公里
assert.equal(s.points, 200);
r = R.complete(s, demo[0], mon1140); // 12 公里 → 加碼
assert.deepEqual([r.bonus, r.state.points, r.state.weekKm], [100, 350, 12]);
r = R.complete(r.state, demo[0], mon1140);
assert.equal(r.bonus, 0);
assert.equal(R.weekProgress(r.state, new Date(2026, 11, 21, 9, 0)), 0); // 下週
r = R.complete(r.state, demo[0], new Date(2026, 11, 21, 9, 0));
assert.deepEqual([r.state.weekKm, r.bonus], [2.4, 0]);

// 兌換
const soy = R.REWARDS.find(x => x.id === 'soymilk');
assert.equal(R.redeem({ ...R.newState(), points: 40 }, soy, mon1140, 'A1B2C3'), null);
const red = R.redeem({ ...R.newState(), points: 100 }, soy, mon1140, 'A1B2C3');
assert.deepEqual([red.points, red.vouchers[0].name, red.vouchers[0].code], [0, '豆漿', 'A1B2C3']);

console.log('全部通過');
