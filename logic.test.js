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

// ---------- 遊戲 ----------
const rolls = (...v) => () => v.length ? v.shift() : 0;
const tue = new Date(2026, 11, 15, 9, 0);

// 十隻吉祥物：五隻普通、三隻稀有、兩隻傳說
assert.equal(new Set(R.MASCOTS.map(m => m.id)).size, 10);
assert.deepEqual(Object.keys(R.TIERS).map(t => R.MASCOTS.filter(m => m.tier === t).length), [5, 3, 2]);

// 走路：只加遊戲里程；走滿 300 公尺遇到第一隻，等級看抽到的數字
s = R.walk(R.newState(), 0.2, mon1140, rolls());
assert.deepEqual([s.met, R.round1(s.state.game.walkKm)], [[], 0.2]);
s = R.walk(s.state, 0.2, mon1140, rolls(0.96, 0.5, 0.5));
assert.deepEqual(s.met, ['lion']);
assert.equal(R.round1(s.state.game.left * 10), 4); // -0.1 + 0.3 + 0.2
assert.deepEqual([s.state.game.orderKm, s.state.game.cardKm, s.state.weekKm], [0, 0, 0]);
assert.deepEqual(R.walk(R.newState(), 0.3, mon1140, rolls(0.75, 0)).met, ['turtle']);
assert.deepEqual(R.walk(R.newState(), 0.3, mon1140, rolls(0, 0)).met, ['bell']);
assert.equal(R.walk(R.newState(), 99, mon1140, rolls()).met.length, 5); // 一次最多 5 隻

// 刷卡借還：騎車里程跟走路、接單分開算，這週公里數一起算
const [gugong, scu, , mrt1] = R.STATIONS;
assert.equal(R.nearest({ lat: 25.0951, lng: 121.5453 }).station.name, '東吳大學');
let g = R.giveBack(R.borrow(R.newState(), mrt1, mon1140), scu, new Date(2026, 11, 14, 11, 55), rolls(0, 0, 0, 0, 0, 0));
assert.deepEqual([g.state.game.cardKm, g.state.game.orderKm, g.state.game.walkKm, g.state.weekKm, g.state.game.ride], [2.4, 0, 0, 2.4, null]);
assert.deepEqual([g.state.history[0].kind, g.state.history[0].start, g.met.length], ['card', mon1140.getTime(), 3]);
g = R.complete(g.state, demo[0], mon1140, rolls());
assert.deepEqual([g.state.game.cardKm, g.state.game.orderKm, g.state.weekKm, g.state.game.day.rides], [2.4, 2.4, 4.8, 2]);
assert.equal(R.giveBack(R.borrow(R.newState(), scu, mon1140), scu, mon1140, rolls()).state.game.day.rides, 0); // 原站借還不算一趟

// 舊版的紀錄：騎車里程從騎乘紀錄補回來
assert.equal(R.newGame([{ km: 2.4 }, { km: 2.7 }]).orderKm, 5.1);

// 每日任務：做完才能領、一天領一次、隔天重來
assert.equal(R.claim(R.newState(), 'rides', mon1140), null);
const paid = R.claim(g.state, 'rides', mon1140);
assert.equal(paid.points, g.state.points + 30);
assert.equal(R.claim(paid, 'rides', mon1140), null);
assert.equal(R.claim(paid, 'rides', tue), null);
assert.equal(R.today(paid.game, tue).rides, 0);

// 邀請碼：不能用自己的、亂打的，也只能用一次
const mine = { ...R.newState(), game: { ...R.newGame(), code: 'ABC234' } };
assert.equal(R.acceptInvite(mine, 'ABC234'), null);
assert.equal(R.acceptInvite(mine, '<b>'), null);
const invited = R.acceptInvite(mine, ' xyz789 ');
assert.deepEqual([invited.points, invited.game.invitedBy], [50, 'XYZ789']);
assert.equal(R.acceptInvite(invited, 'QQQ222'), null);

// 抵學分：騎 12 公里＋走 4 公里是 2 小時，抵掉 1.8 小時；示範模式不扣時數
const sporty = { ...R.newState(), game: { ...R.newGame(), orderKm: 12, walkKm: 4 } };
const credit = R.applyCredit(sporty, mon1140, 'A1B2C3');
assert.deepEqual([R.round1(R.creditLeft(credit.game) * 10), credit.vouchers[0].name], [2, '抵 0.1 學分']);
assert.equal(R.applyCredit(credit, mon1140, 'A1B2C3'), null);
assert.equal(R.applyCredit({ ...R.newState(), demo: true }, mon1140, 'A1B2C3').game.creditUsed, 0);

// 網頁的走路距離：太不準、原地飄、像坐車的都不算
const at = (lat, sec, acc = 10) => ({ lat, lng: 121.5, acc, t: sec * 1000 });
const p0 = at(25, 0);
assert.deepEqual(R.walkStep(null, p0), { last: p0, km: 0 });
assert.equal(R.walkStep(p0, at(25.0005, 40, 80)).km, 0);
assert.equal(R.walkStep(p0, at(25.00005, 40)).last, p0);
assert.equal(Math.round(R.walkStep(p0, at(25.0005, 40)).km * 1000), 56); // 40 秒走 56 公尺
assert.equal(R.walkStep(p0, at(25.0005, 5)).km, 0); // 5 秒 56 公尺，是車

console.log('全部通過');
