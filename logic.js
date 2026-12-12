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
    { id: 'lottery', name: '每月抽獎', icon: '🎁', cost: 50 },
  ];

  // 示範用的下課尖峰：學校這頭沒車、捷運站那頭滿站。畫面會標「示範資料」
  const DEMO_BIKES = { '500104061': 5, '500104142': 0, '500104077': 3, '500104107': 58, '500104041': 30 };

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

  // 這週的代號：那週星期一的日期（手機當地時間）
  function weekKey(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function newState() {
    return { wallet: 0, points: 0, weekKey: '', weekKm: 0, bonusWeek: '', active: null, history: [], vouchers: [], demo: false };
  }

  function weekProgress(state, now) {
    return state.weekKey === weekKey(now) ? state.weekKm : 0;
  }

  // 送達：入帳、加點數、算這週公里數；剛好騎滿 10 公里那次加碼一次
  function complete(state, task, now) {
    const wk = weekKey(now);
    const weekKm = round1(weekProgress(state, now) + task.km);
    const bonus = weekKm >= GOAL_KM && state.bonusWeek !== wk ? GOAL_BONUS : 0;
    const record = { time: now.getTime(), from: task.from.name, to: task.to.name, km: task.km, reward: task.reward, points: task.points + bonus };
    return {
      bonus,
      state: {
        ...state,
        wallet: state.wallet + task.reward,
        points: state.points + task.points + bonus,
        weekKey: wk, weekKm,
        bonusWeek: bonus ? wk : state.bonusWeek,
        active: null,
        history: [record, ...state.history].slice(0, 50),
      },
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
    round1, pick, status, distKm, makeTasks, nextClassEnd, weekKey, newState, weekProgress, complete, redeem, demoStations, kcal,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Relay = api;
})(this);
