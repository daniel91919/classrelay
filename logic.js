// 下課接力：任務、點數的規則。網頁版用這份；iPhone 版的 RelayLogic.swift 照同樣規則寫。
(function (root) {
  'use strict';

  const DATA_URL = 'https://tcgbusfs.blob.core.windows.net/dotapp/youbike/v2/youbike_immediate.json';

  // 路線上的 5 站，從學校這頭排到捷運站那頭。total、lat、lng 是 2026-12 的值，示範模式和抓不到資料時用。
  const STATIONS = [
    { sno: '500104061', name: '國立故宮博物院', area: 'campus', total: 27, lat: 25.09833, lng: 121.54788 },
    { sno: '500104142', name: '東吳大學', area: 'campus', total: 22, lat: 25.095, lng: 121.54521 },
    { sno: '500104077', name: '至善臨溪路口', area: 'campus', total: 48, lat: 25.09709, lng: 121.54229 },
    { sno: '500104107', name: '捷運士林站(1號出口)', area: 'mrt', total: 60, lat: 25.09643, lng: 121.52519 },
    { sno: '500104041', name: '捷運士林站(2號出口)', area: 'mrt', total: 30, lat: 25.09343, lng: 121.52642 },
  ];

  // 東吳每節下課的時間（從 0 點算起的分鐘），照註冊課務組節次表；第 9 節用 17:10–18:00 那種
  const CLASS_ENDS = [540, 600, 660, 720, 780, 840, 900, 960, 1020, 1080, 1155, 1210, 1270, 1325];

  const GOAL_KM = 10;       // 每週騎滿幾公里算達標
  const GOAL_BONUS = 100;   // 達標加碼的點數
  const TASK_MINUTES = 20;  // 接單後幾分鐘內要送到
  const ARRIVE_KM = 0.15;   // 離終點站多近算送達

  const REWARDS = [
    { id: 'soymilk', name: '豆漿', icon: '🥛', cost: 100 },
    { id: 'chicken', name: '雞胸肉', icon: '🍗', cost: 300 },
    { id: 'goods', name: '民生物資', icon: '🧻', cost: 500 },
    { id: 'transit50', name: '大眾運輸儲值金 NT$50', icon: '🚌', cost: 250 },
    { id: 'transit100', name: '大眾運輸儲值金 NT$100', icon: '🚇', cost: 500 },
    { id: 'lottery', name: '每月抽獎', icon: '🎁', cost: 50 },
  ];

  // 示範用的下課尖峰：學校這頭沒車、捷運站那頭滿站。畫面會標「示範資料」
  const DEMO_BIKES = { '500104061': 5, '500104142': 0, '500104077': 3, '500104107': 58, '500104041': 30 };

  // 吉祥物：等級越高越難遇到（數字是每 100 次裡大約幾次）。圖在 m/<id>.png
  const TIERS = { 普通: 70, 稀有: 25, 傳說: 5 };
  const MASCOTS = [
    { id: 'bell', name: '鈴鈴', tier: '普通', line: '超車前先按一下鈴。' },
    { id: 'wheel', name: '輪輪', tier: '普通', line: '出發前捏一下輪胎。' },
    { id: 'light', name: '燈燈', tier: '普通', line: '綠燈再走，黃燈別衝。' },
    { id: 'zebra', name: '斑斑', tier: '普通', line: '有人過馬路，車要停。' },
    { id: 'basket', name: '籃籃', tier: '普通', line: '書包放我這，兩手握好。' },
    { id: 'turtle', name: '帽帽', tier: '稀有', line: '慢慢騎，也會到。' },
    { id: 'frog', name: '呱呱', tier: '稀有', line: '下雨路滑，早點煞車。' },
    { id: 'firefly', name: '亮亮', tier: '稀有', line: '天黑就把車燈打開。' },
    { id: 'dragon', name: '溪溪', tier: '傳說', line: '車跟溪水一樣，會流動才好用。' },
    { id: 'lion', name: '風風', tier: '傳說', line: '遇到我，今天一路順風。' },
  ];
  const MAX_LEVEL = 5;      // 遇到同一隻會升級，最高幾級
  const RIDE_PACE = 0.4;    // 騎 1 公里當走 0.4 公里算，才不會一趟遇到一大堆
  const QUESTS = [
    { id: 'walk', name: '走路 1 公里', goal: 1, unit: '公里', points: 20 },
    { id: 'met', name: '遇到 2 隻吉祥物', goal: 2, unit: '隻', points: 20 },
    { id: 'rides', name: '騎車 1 趟', goal: 1, unit: '趟', points: 30 },
  ];
  const INVITE_POINTS = 50; // 輸入好友邀請碼拿到的點數
  // 0.1 學分要幾小時：借用大學法施行細則第 23 條「授課滿 18 小時 1 學分」。這是報告的構想，東吳還沒有這個制度
  const CREDIT_HOURS = 1.8;

  const round1 = x => Math.round(x * 10) / 10;

  // 市府資料 → 路線上的站。缺欄位或數字怪的站直接略過
  function pick(rows) {
    if (!Array.isArray(rows)) return [];
    const byId = new Map(rows.map(r => [String(r && r.sno), r]));
    const out = [];
    for (const s of STATIONS) {
      const r = byId.get(s.sno);
      if (!r) continue;
      const total = Number(r.Quantity), bikes = Number(r.available_rent_bikes), docks = Number(r.available_return_bikes);
      if (![total, bikes, docks].every(Number.isFinite) || total <= 0 || bikes < 0 || docks < 0) continue;
      out.push({ ...s, total, bikes, docks, active: String(r.act) === '1', time: String(r.mday || '') });
    }
    return out;
  }

  function status(s) {
    if (s.active === false) return 'off';
    if (s.bikes <= 2) return 'empty';
    if (s.docks <= 2) return 'full';
    if (s.bikes / s.total < 0.3) return 'low';
    return 'ok';
  }

  // 兩點的直線距離（公里）
  function distKm(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  // 最缺車的站先排；每站找「多出最多車」的站來補（滿站優先），補到一半。最多 3 單
  function makeTasks(stations, now) {
    const half = s => Math.ceil(s.total / 2);
    const left = new Map(stations.map(s => [s.sno, s.bikes - half(s)]));
    const targets = stations
      .filter(s => (status(s) === 'empty' || status(s) === 'low') && half(s) - s.bikes > 0)
      .sort((a, b) => a.bikes / a.total - b.bikes / b.total);
    const tasks = [];
    for (const t of targets) {
      const src = stations
        .filter(s => s.sno !== t.sno && s.active !== false && left.get(s.sno) > 0)
        .sort((a, b) => (status(b) === 'full') - (status(a) === 'full') || left.get(b.sno) - left.get(a.sno))[0];
      if (!src) continue;
      const bikes = Math.min(half(t) - t.bikes, left.get(src.sno));
      left.set(src.sno, left.get(src.sno) - bikes);
      // shortcut: 直線距離 ×1.2 當騎乘距離；要更準再換成真的路線距離
      const km = round1(distKm(src, t) * 1.2);
      const far = km >= 1; // 組上的結論：長程要比公車票 15 元多，才有人接
      tasks.push({
        id: src.sno + '>' + t.sno, from: src, to: t, bikes, km,
        reward: far ? 20 : 10, points: far ? 50 : 10,
        minutes: Math.max(1, Math.round(km / 12 * 60)),
        deadline: now.getTime() + TASK_MINUTES * 60000,
      });
      if (tasks.length === 3) break;
    }
    return tasks;
  }

  // 下一次下課的時間；週末或今天的課都上完了回傳 null
  function nextClassEnd(now) {
    const day = now.getDay();
    if (day === 0 || day === 6) return null;
    const mins = now.getHours() * 60 + now.getMinutes();
    const end = CLASS_ENDS.find(m => m > mins);
    if (end === undefined) return null;
    const d = new Date(now);
    d.setHours(Math.floor(end / 60), end % 60, 0, 0);
    return d;
  }

  // 日期代號（手機當地時間）
  function dayKey(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  // 這週的代號：那週星期一的日期
  function weekKey(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return dayKey(d);
  }

  // 遊戲的資料。遊戲里程只算走路（walkKm）；騎車里程分接單（orderKm）和刷卡（cardKm）。
  // 舊版沒有這一塊，騎車里程就從以前的騎乘紀錄補回來
  function newGame(history = []) {
    return {
      code: '', invitedBy: '', walkKm: 0, orderKm: round1(history.reduce((sum, h) => sum + h.km, 0)), cardKm: 0, ride: null,
      day: newDay(''), bag: {}, left: 0.3, creditUsed: 0,
    };
  }
  const newDay = key => ({ key, walk: 0, met: 0, rides: 0, claimed: [] });

  function newState() {
    return { wallet: 0, points: 0, weekKey: '', weekKm: 0, bonusWeek: '', active: null, history: [], vouchers: [], demo: false, game: newGame() };
  }

  function weekProgress(state, now) {
    return state.weekKey === weekKey(now) ? state.weekKm : 0;
  }

  // 騎完一趟（接單送達或刷卡還車）：入帳、加點數、算騎車里程；這週剛好騎滿 10 公里那次加碼一次；沿路遇到誰也在這裡算
  function addRide(state, ride, now, rnd) {
    const wk = weekKey(now);
    const weekKm = round1(weekProgress(state, now) + ride.km);
    const bonus = weekKm >= GOAL_KM && state.bonusWeek !== wk ? GOAL_BONUS : 0;
    const field = ride.kind === 'card' ? 'cardKm' : 'orderKm';
    const day = today(state.game, now);
    const game = { ...state.game, [field]: round1(state.game[field] + ride.km), day: { ...day, rides: day.rides + (ride.km > 0 ? 1 : 0) } };
    const r = meet(game, ride.km * RIDE_PACE, now, rnd);
    return {
      bonus, met: r.met,
      state: {
        ...state,
        wallet: state.wallet + ride.reward,
        points: state.points + ride.points + bonus,
        weekKey: wk, weekKm,
        bonusWeek: bonus ? wk : state.bonusWeek,
        history: [{ ...ride, time: now.getTime(), points: ride.points + bonus }, ...state.history].slice(0, 50),
        game: r.game,
      },
    };
  }

  // 接單送達。接單的時間當借車、送達的時間當還車
  function complete(state, task, now, rnd = Math.random) {
    const start = state.active ? state.active.acceptedAt : now.getTime();
    return addRide({ ...state, active: null },
      { kind: 'order', start, from: task.from.name, to: task.to.name, km: task.km, reward: task.reward, points: task.points }, now, rnd);
  }

  function nearest(here) {
    return STATIONS.map(station => ({ station, km: distKm(here, station) })).sort((a, b) => a.km - b.km)[0];
  }

  function borrow(state, station, now) {
    return { ...state, game: { ...state.game, ride: { sno: station.sno, at: now.getTime() } } };
  }

  function giveBack(state, station, now, rnd = Math.random) {
    const { sno, at } = state.game.ride;
    const from = STATIONS.find(s => s.sno === sno);
    // shortcut: 借還同一站算 0 公里；正式串接 YouBike 借還紀錄後再用真的里程
    const km = round1(distKm(from, station) * 1.2);
    return addRide({ ...state, game: { ...state.game, ride: null } },
      { kind: 'card', start: at, from: from.name, to: station.name, km, reward: 0, points: 0 }, now, rnd);
  }

  // 今天的遊戲進度；換日就從 0 開始
  const today = (game, now) => game.day.key === dayKey(now) ? game.day : newDay(dayKey(now));

  function draw(rnd) {
    let roll = rnd() * 100;
    const tier = Object.keys(TIERS).find(t => (roll -= TIERS[t]) < 0);
    const pool = MASCOTS.filter(m => m.tier === tier);
    return pool[Math.floor(rnd() * pool.length)].id;
  }

  // 沿路遇到誰：走滿 left 公里就出現一隻，再隨機決定下一隻在 300–700 公尺外。一次最多 5 隻
  function meet(game, km, now, rnd) {
    const met = [], bag = { ...game.bag };
    let left = game.left - km;
    while (left <= 0 && met.length < 5) {
      const id = draw(rnd);
      met.push(id);
      bag[id] = (bag[id] || 0) + 1;
      left += 0.3 + rnd() * 0.4;
    }
    const day = today(game, now);
    return { met, game: { ...game, bag, left: left > 0 ? left : 0.3, day: { ...day, met: day.met + met.length } } };
  }

  function walk(state, km, now, rnd = Math.random) {
    const day = today(state.game, now);
    const r = meet({ ...state.game, walkKm: state.game.walkKm + km, day: { ...day, walk: day.walk + km } }, km, now, rnd);
    return { met: r.met, state: { ...state, game: r.game } };
  }

  // 網頁用定位算走了多遠（iPhone 版用手機的計步器）。p = { lat, lng, acc 公尺, t 毫秒 }
  function walkStep(last, p) {
    if (p.acc > 50) return { last, km: 0 };                        // 定位太不準，等下一筆
    if (!last) return { last: p, km: 0 };
    const km = distKm(last, p), hours = (p.t - last.t) / 3600000;
    if (km * 1000 < Math.max(15, p.acc)) return { last, km: 0 };   // 可能只是定位在飄
    if (hours <= 0 || km / hours > 9) return { last: p, km: 0 };   // 比走路快很多：在騎車或坐車，不算
    return { last: p, km };
  }

  // 每日任務領點數；還沒做完或領過了回傳 null
  function claim(state, id, now) {
    const quest = QUESTS.find(q => q.id === id), day = today(state.game, now);
    if (!quest || day[id] < quest.goal || day.claimed.includes(id)) return null;
    return { ...state, points: state.points + quest.points, game: { ...state.game, day: { ...day, claimed: [...day.claimed, id] } } };
  }

  // 輸入好友的邀請碼；格式不對、自己的、或已經用過就回傳 null
  function acceptInvite(state, text) {
    const code = String(text).trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code) || code === state.game.code || state.game.invitedBy) return null;
    return { ...state, points: state.points + INVITE_POINTS, game: { ...state.game, invitedBy: code } };
  }

  // shortcut: 運動時數用公里推（騎車時速 12、走路時速 4），要更準再記實際時間
  const sportHours = game => (game.orderKm + game.cardKm) / 12 + game.walkKm / 4;
  const creditLeft = game => sportHours(game) - game.creditUsed;

  // 申請抵 0.1 學分；時數不夠回傳 null（示範模式可以直接試，不扣時數）
  function applyCredit(state, now, code) {
    const enough = creditLeft(state.game) >= CREDIT_HOURS;
    if (!enough && !state.demo) return null;
    return {
      ...state,
      game: { ...state.game, creditUsed: state.game.creditUsed + (enough ? CREDIT_HOURS : 0) },
      vouchers: [{ time: now.getTime(), name: '抵 0.1 學分', icon: '🎓', cost: 0, code }, ...state.vouchers].slice(0, 50),
    };
  }

  // 點數不夠回傳 null
  function redeem(state, reward, now, code) {
    if (state.points < reward.cost) return null;
    return {
      ...state,
      points: state.points - reward.cost,
      vouchers: [{ time: now.getTime(), name: reward.name, icon: reward.icon, cost: reward.cost, code }, ...state.vouchers].slice(0, 50),
    };
  }

  function demoStations() {
    return STATIONS.map(s => {
      const bikes = DEMO_BIKES[s.sno];
      return { ...s, bikes, docks: s.total - bikes, active: true, time: '' };
    });
  }

  // shortcut: 一公里約 27 大卡（60 公斤中速騎乘的估計），之後可依體重算
  const kcal = km => Math.round(km * 27);

  const api = {
    DATA_URL, STATIONS, CLASS_ENDS, GOAL_KM, GOAL_BONUS, TASK_MINUTES, ARRIVE_KM, REWARDS,
    TIERS, MASCOTS, MAX_LEVEL, RIDE_PACE, QUESTS, INVITE_POINTS, CREDIT_HOURS,
    round1, pick, status, distKm, makeTasks, nextClassEnd, weekKey, newState, newGame, weekProgress, complete, redeem, demoStations, kcal,
    nearest, borrow, giveBack, today, meet, walk, walkStep, claim, acceptInvite, sportHours, creditLeft, applyCredit,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Relay = api;
})(this);
