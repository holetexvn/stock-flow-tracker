"use strict";

// Mỗi lệnh khớp: [giây trong ngày, giá (đồng), khối lượng (cp), chiều]
// chiều: 1 = mua chủ động, -1 = bán chủ động, 2 = ATO, 3 = ATC, 0 = không rõ
const DEFAULTS = { ruleA: true, aN: 3, aW: 10, ruleB: true, bK: 4, bT: 2, bG: 60, ruleC: false, cL: 100 };
const SVGNS = "http://www.w3.org/2000/svg";
const state = { manifest: null, cache: new Map(), sym: null, period: "day", f: loadFilter() };

function loadFilter() {
  try {
    const saved = JSON.parse(localStorage.getItem("sft-filter") || "null");
    return Object.assign({}, DEFAULTS, saved || {});
  } catch { return Object.assign({}, DEFAULTS); }
}
function saveFilter() { localStorage.setItem("sft-filter", JSON.stringify(state.f)); }

async function loadDay(sym, date) {
  const key = sym + "/" + date;
  if (!state.cache.has(key)) {
    state.cache.set(key, fetch("data/" + key + ".json").then(r => {
      if (!r.ok) throw new Error("Không tải được " + key);
      return r.json();
    }).then(j => j.ticks));
  }
  return state.cache.get(key);
}

// Trả về mảng boolean: true = lệnh bị coi là auto
function flagAuto(ticks, f) {
  const flagged = new Array(ticks.length).fill(false);
  const groups = new Map();
  ticks.forEach((t, i) => {
    if (t[3] !== 1 && t[3] !== -1) return;
    if (f.ruleC && t[2] <= f.cL) flagged[i] = true;
    const k = t[2] + ":" + t[3];
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });
  for (const idx of groups.values()) {
    const times = idx.map(i => ticks[i][0]);
    if (f.ruleA && idx.length >= f.aN) {
      let j = 0;
      for (let k = 0; k < idx.length; k++) {
        while (times[k] - times[j] > f.aW) j++;
        if (k - j + 1 >= f.aN) for (let m = j; m <= k; m++) flagged[idx[m]] = true;
      }
    }
    if (f.ruleB && idx.length >= f.bK) {
      let s = 0;
      while (s < idx.length - 1) {
        const g0 = times[s + 1] - times[s];
        let e = s + 1;
        if (g0 <= f.bG) {
          while (e + 1 < idx.length) {
            const g = times[e + 1] - times[e];
            if (g > f.bG || Math.abs(g - g0) > f.bT) break;
            e++;
          }
        }
        if (e - s + 1 >= f.bK) for (let m = s; m <= e; m++) flagged[idx[m]] = true;
        s = e > s + 1 ? e : s + 1;
      }
    }
  }
  return flagged;
}

function emptyAgg() {
  return { buyV: 0, sellV: 0, buyVal: 0, sellVal: 0, rBuyV: 0, rSellV: 0, rBuyVal: 0, rSellVal: 0, n: 0, nFlag: 0, vFlag: 0, vAct: 0 };
}
function addDay(agg, ticks, flagged) {
  ticks.forEach((t, i) => {
    const side = t[3];
    if (side !== 1 && side !== -1) return;
    const v = t[2], val = t[1] * t[2];
    agg.n++; agg.vAct += v;
    if (side === 1) { agg.buyV += v; agg.buyVal += val; } else { agg.sellV += v; agg.sellVal += val; }
    if (flagged[i]) { agg.nFlag++; agg.vFlag += v; return; }
    if (side === 1) { agg.rBuyV += v; agg.rBuyVal += val; } else { agg.rSellV += v; agg.rSellVal += val; }
  });
  return agg;
}

function bucketOf(date, period) {
  if (period === "day") return { key: date, label: fmtDate(date) };
  const d = new Date(date + "T00:00:00Z");
  if (period === "month") {
    const k = date.slice(0, 7);
    return { key: k, label: "Th " + k.slice(5) + "/" + k.slice(0, 4) };
  }
  const dow = (d.getUTCDay() + 6) % 7; // thứ Hai = 0
  const mon = new Date(d.getTime() - dow * 86400000).toISOString().slice(0, 10);
  return { key: mon, label: "Tuần " + fmtDate(mon) };
}

const nf = new Intl.NumberFormat("vi-VN");
const nf1 = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function fmtDate(d) { return d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(0, 4); }
function ty(v) { return nf1.format(v / 1e9); }
function signCls(v) { return v > 0 ? "pos" : v < 0 ? "neg" : ""; }
function el(tag, attrs, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}
function svgEl(tag, attrs, text) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

async function computeSym(sym) {
  const dates = state.manifest.dates[sym] || [];
  const days = [];
  const all = await Promise.all(dates.map(d => loadDay(sym, d)));
  for (const [i, date] of dates.entries()) {
    const ticks = all[i];
    const flagged = flagAuto(ticks, state.f);
    days.push({ date, ticks, flagged, agg: addDay(emptyAgg(), ticks, flagged) });
  }
  return days;
}

async function renderOverview() {
  const tbody = document.querySelector("#overview tbody");
  const rows = [];
  let latest = "";
  await Promise.all(state.manifest.symbols.map(s => {
    const ds = state.manifest.dates[s.symbol] || [];
    return ds.length ? loadDay(s.symbol, ds[ds.length - 1]) : null;
  }));
  for (const s of state.manifest.symbols) {
    const dates = state.manifest.dates[s.symbol] || [];
    const date = dates[dates.length - 1];
    if (!date) { rows.push({ s, agg: null }); continue; }
    if (date > latest) latest = date;
    const ticks = await loadDay(s.symbol, date);
    rows.push({ s, date, agg: addDay(emptyAgg(), ticks, flagAuto(ticks, state.f)) });
  }
  document.getElementById("ov-day").textContent = latest ? fmtDate(latest) : "";
  const maxAbs = Math.max(1, ...rows.filter(r => r.agg).map(r => Math.abs(r.agg.rBuyVal - r.agg.rSellVal)));
  tbody.replaceChildren();
  for (const { s, agg } of rows) {
    const tr = el("tr", { "data-sym": s.symbol });
    if (s.symbol === state.sym) tr.className = "sel";
    const name = el("td"); name.append(el("b", {}, s.symbol), document.createTextNode(" " + s.name));
    tr.append(name);
    if (!agg) { tr.append(el("td", { colspan: "4", class: "empty" }, "Chưa có dữ liệu")); tbody.append(tr); continue; }
    const raw = agg.buyVal - agg.sellVal, real = agg.rBuyVal - agg.rSellVal;
    tr.append(el("td", { class: "num " + signCls(raw) }, ty(raw)));
    tr.append(el("td", { class: "num " + signCls(real) }, ty(real)));
    tr.append(el("td", { class: "num" }, nf.format(agg.nFlag) + " / " + nf.format(agg.n)));
    const dir = el("td"); const wrap = el("span", { class: "dir" });
    const w = Math.round(Math.abs(real) / maxAbs * 120);
    wrap.append(el("span", { class: "bar", style: `width:${w}px;background:var(${real >= 0 ? "--buy" : "--sell"})` }));
    wrap.append(el("span", { class: signCls(real) }, real >= 0 ? "Vào" : "Ra"));
    dir.append(wrap); tr.append(dir);
    tr.addEventListener("click", () => { setSym(s.symbol); document.getElementById("detail-title").scrollIntoView({ behavior: "smooth" }); });
    tbody.append(tr);
  }
}

function card(k, v, s, cls) {
  const c = el("div", { class: "card" });
  c.append(el("div", { class: "k" }, k), el("div", { class: "v " + (cls || "") }, v));
  if (s) c.append(el("div", { class: "s" }, s));
  return c;
}

async function renderDetail() {
  const sym = state.sym;
  const meta = state.manifest.symbols.find(s => s.symbol === sym);
  document.getElementById("d-sym").textContent = meta ? `${sym} · ${meta.name}` : sym;
  const days = await computeSym(sym);
  const cards = document.getElementById("cards");
  cards.replaceChildren();
  if (!days.length) { cards.append(el("p", { class: "empty" }, "Chưa có dữ liệu cho mã này.")); return; }

  const buckets = new Map();
  for (const d of days) {
    const b = bucketOf(d.date, state.period);
    if (!buckets.has(b.key)) buckets.set(b.key, { label: b.label, agg: emptyAgg(), days: 0 });
    const tgt = buckets.get(b.key);
    tgt.days++;
    const a = d.agg;
    for (const k of Object.keys(a)) tgt.agg[k] += a[k];
  }
  const list = [...buckets.entries()].sort((x, y) => x[0] < y[0] ? -1 : 1).map(([, v]) => v);
  const cur = list[list.length - 1];
  const a = cur.agg;
  const raw = a.buyVal - a.sellVal, real = a.rBuyVal - a.rSellVal;
  const pct = a.vAct ? a.vFlag / a.vAct * 100 : 0;
  cards.append(
    card(`Kỳ gần nhất`, cur.label, cur.days + " phiên có dữ liệu"),
    card("Ròng gốc", ty(raw) + " tỷ", `Mua ${nf.format(a.buyV)} · Bán ${nf.format(a.sellV)} cp`, signCls(raw)),
    card("Ròng sau lọc auto", ty(real) + " tỷ", `Mua ${nf.format(a.rBuyV)} · Bán ${nf.format(a.rSellV)} cp`, signCls(real)),
    card("Bị lọc là auto", nf1.format(pct) + "% KL", `${nf.format(a.nFlag)} / ${nf.format(a.n)} lệnh khớp`)
  );

  document.getElementById("period-label").textContent = { day: "ngày", week: "tuần", month: "tháng" }[state.period];
  drawBars(list);
  const last = days[days.length - 1];
  document.getElementById("intra-day").textContent = fmtDate(last.date);
  drawIntraday(last);

  const tbody = document.querySelector("#periods tbody");
  tbody.replaceChildren();
  for (const b of list.slice().reverse()) {
    const g = b.agg, r0 = g.buyVal - g.sellVal, r1 = g.rBuyVal - g.rSellVal;
    const tr = el("tr");
    tr.append(
      el("td", {}, b.label),
      el("td", { class: "num" }, nf.format(g.buyV)),
      el("td", { class: "num" }, nf.format(g.sellV)),
      el("td", { class: "num " + signCls(r0) }, ty(r0)),
      el("td", { class: "num" }, nf.format(g.rBuyV)),
      el("td", { class: "num" }, nf.format(g.rSellV)),
      el("td", { class: "num " + signCls(r1) }, ty(r1)),
      el("td", { class: "num" }, nf1.format(g.vAct ? g.vFlag / g.vAct * 100 : 0) + "%")
    );
    tbody.append(tr);
  }
}

function drawBars(list) {
  const W = 900, H = 260, P = { l: 56, r: 12, t: 12, b: 36 };
  const vals = list.flatMap(b => [b.agg.buyVal - b.agg.sellVal, b.agg.rBuyVal - b.agg.rSellVal]);
  const max = Math.max(1, ...vals.map(Math.abs));
  const y = v => P.t + (H - P.t - P.b) / 2 - v / max * (H - P.t - P.b) / 2;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Biểu đồ giá trị ròng theo kỳ" });
  for (const v of [max, max / 2, 0, -max / 2, -max]) {
    svg.append(svgEl("line", { x1: P.l, x2: W - P.r, y1: y(v), y2: y(v), stroke: "#26304a", "stroke-width": v === 0 ? 1.5 : 1 }));
    svg.append(svgEl("text", { x: P.l - 6, y: y(v) + 4, "text-anchor": "end" }, ty(v)));
  }
  const slot = (W - P.l - P.r) / Math.max(list.length, 1);
  const bw = Math.min(28, slot * 0.35);
  list.forEach((b, i) => {
    const cx = P.l + slot * (i + 0.5);
    [[b.agg.buyVal - b.agg.sellVal, "#5b6b8c", -1], [b.agg.rBuyVal - b.agg.rSellVal, "#f5b83d", 1]].forEach(([v, c, o]) => {
      const x = o < 0 ? cx - bw - 1 : cx + 1;
      const y0 = y(0), y1 = y(v);
      const r = svgEl("rect", { x, y: Math.min(y0, y1), width: bw, height: Math.max(1, Math.abs(y1 - y0)), fill: c, rx: 2 });
      r.append(svgEl("title", {}, `${b.label}: ${ty(v)} tỷ`));
      svg.append(r);
    });
    if (list.length <= 24 || i % Math.ceil(list.length / 24) === 0)
      svg.append(svgEl("text", { x: cx, y: H - 12, "text-anchor": "middle" }, b.label));
  });
  document.getElementById("bars").replaceChildren(svg);
}

function drawIntraday(day) {
  const W = 900, H = 240, P = { l: 72, r: 12, t: 12, b: 30 };
  const t0 = 9 * 3600 + 15 * 60, t1 = 14 * 3600 + 45 * 60;
  const raw = [[t0, 0]], real = [[t0, 0]];
  let cr = 0, cl = 0;
  day.ticks.forEach((t, i) => {
    if (t[3] !== 1 && t[3] !== -1) return;
    cr += t[3] * t[2]; raw.push([t[0], cr]);
    if (!day.flagged[i]) { cl += t[3] * t[2]; real.push([t[0], cl]); }
  });
  const all = raw.concat(real).map(p => p[1]);
  const lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  const span = hi - lo || 1;
  const x = s => P.l + (Math.min(Math.max(s, t0), t1) - t0) / (t1 - t0) * (W - P.l - P.r);
  const y = v => P.t + (hi - v) / span * (H - P.t - P.b);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Khối lượng ròng cộng dồn trong phiên" });
  for (const v of [hi, (hi + lo) / 2, lo, 0]) {
    svg.append(svgEl("line", { x1: P.l, x2: W - P.r, y1: y(v), y2: y(v), stroke: "#26304a", "stroke-width": v === 0 ? 1.5 : 1 }));
    svg.append(svgEl("text", { x: P.l - 6, y: y(v) + 4, "text-anchor": "end" }, nf.format(Math.round(v))));
  }
  for (const h of [9.5, 10, 11, 13, 14]) {
    const s = h * 3600;
    svg.append(svgEl("text", { x: x(s), y: H - 8, "text-anchor": "middle" }, `${Math.floor(h)}:${h % 1 ? "30" : "00"}`));
  }
  const path = pts => pts.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join("");
  svg.append(svgEl("path", { d: path(raw), fill: "none", stroke: "#5b6b8c", "stroke-width": 1.5 }));
  svg.append(svgEl("path", { d: path(real), fill: "none", stroke: "#f5b83d", "stroke-width": 2 }));
  document.getElementById("intra").replaceChildren(svg);
}

function setSym(sym) {
  state.sym = sym;
  document.getElementById("sym").value = sym;
  history.replaceState(null, "", "#" + sym);
  refresh();
}

let running = false, dirty = false;
async function refresh() {
  if (running) { dirty = true; return; }
  running = true;
  do {
    dirty = false;
    try { await renderOverview(); await renderDetail(); }
    catch (e) { console.error(e); document.getElementById("cards").replaceChildren(el("p", { class: "empty" }, "Lỗi tải dữ liệu: " + e.message)); }
  } while (dirty);
  running = false;
}

function bindFilters() {
  const ids = Object.keys(DEFAULTS);
  const sync = () => ids.forEach(id => {
    const n = document.getElementById(id);
    if (n.type === "checkbox") n.checked = state.f[id]; else n.value = state.f[id];
  });
  sync();
  ids.forEach(id => document.getElementById(id).addEventListener("change", ev => {
    const n = ev.target;
    if (n.type === "checkbox") state.f[id] = n.checked;
    else {
      const v = Number(n.value);
      if (!Number.isFinite(v) || v < Number(n.min) || v > Number(n.max)) { n.value = state.f[id]; return; }
      state.f[id] = v;
    }
    saveFilter(); refresh();
  }));
  document.getElementById("reset").addEventListener("click", () => {
    state.f = Object.assign({}, DEFAULTS); saveFilter(); sync(); refresh();
  });
}

async function init() {
  const r = await fetch("data/manifest.json", { cache: "no-cache" });
  state.manifest = await r.json();
  const m = state.manifest;
  document.getElementById("updated").textContent = "Cập nhật: " + new Date(m.updatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  document.getElementById("rank-note").textContent = m.rankingNote || "";
  const sel = document.getElementById("sym");
  for (const s of m.symbols) sel.append(el("option", { value: s.symbol }, `${s.symbol} · ${s.name}`));
  sel.addEventListener("change", () => setSym(sel.value));
  document.querySelectorAll(".seg button").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll(".seg button").forEach(x => x.classList.toggle("on", x === b));
    state.period = b.dataset.period; refresh();
  }));
  bindFilters();
  const fromHash = location.hash.slice(1).toUpperCase();
  setSym(m.symbols.some(s => s.symbol === fromHash) ? fromHash : m.symbols[0].symbol);
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1).toUpperCase();
    if (h !== state.sym && m.symbols.some(s => s.symbol === h)) setSym(h);
  });
}

init().catch(e => { document.body.prepend(el("p", { class: "empty" }, "Không tải được dữ liệu: " + e.message)); });
