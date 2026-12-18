/* הכסף שלנו – main app. All data lives in this browser (localStorage). */
(function () {
  'use strict';
  const P = window.FFParser, C = window.FFCat, I = window.FFInsights;
  const KEY = 'ff:data:v1';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, dec = 0) => (n < 0 ? '-' : '') + '₪' + Math.abs(n).toLocaleString('he-IL', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const monthOf = (d) => d.slice(0, 7);
  const monthLabel = (m) => { const [y, mo] = m.split('-'); return `${['ינו', 'פבר', 'מרץ', 'אפר', 'מאי', 'יוני', 'יולי', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'][+mo - 1]} ${y.slice(2)}`; };
  const dateLabel = (d) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4);
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  const catMeta = Object.fromEntries(C.CATEGORIES.map((c) => [c.id, c]));
  const expenseCats = C.CATEGORIES.filter((c) => !c.excluded && !c.income);

  // ---------- state ----------
  let db = load();
  const ui = { tab: 'dashboard', txLimit: 150, txCat: '', txSearch: '', txType: '', charts: {} };

  function blank() {
    return { version: 1, txs: [], imports: [], settings: { owners: { a: 'אני', b: 'אשתי' }, rules: [], budgets: {}, goals: [], subsStatus: {}, period: 'last6', owner: 'all' } };
  }
  function load() {
    try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.txs) return Object.assign(blank(), d, { settings: Object.assign(blank().settings, d.settings) }); } catch (e) { /* ignore */ }
    return blank();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('השמירה בדפדפן נכשלה (ייתכן שהאחסון מלא). כדאי לייצא גיבוי.'); }
  }
  const ownerName = (o) => (o === 'joint' ? 'משותף' : db.settings.owners[o] || o);

  // ---------- transactions ----------
  function hashTx(t, n) { return [t.date, t.amount.toFixed(2), C.normKey(t.desc), t.owner, n].join('|'); }

  function addTransactions(raw, meta) {
    const existing = new Set(db.txs.map((t) => t.hash));
    const seen = new Map();
    const importId = uid();
    let added = 0, dup = 0;
    for (const r of raw) {
      const t = { date: r.date, desc: r.desc, details: r.details || '', amount: r.amount, owner: meta.owner || r.owner, source: meta.source || r.source, kind: meta.kind || r.kind };
      const base = hashTx(t, 0);
      const n = (seen.get(base) || 0); seen.set(base, n + 1);
      t.hash = hashTx(t, n);
      if (existing.has(t.hash)) { dup++; continue; }
      t.id = uid(); t.importId = importId;
      t.category = C.categorize(t, db.settings.rules);
      db.txs.push(t); added++;
    }
    if (added) db.imports.push({ id: importId, file: meta.file || '', source: meta.source, owner: meta.owner, count: added, at: new Date().toISOString() });
    db.txs.sort((a, b) => (a.date < b.date ? 1 : -1));
    save();
    return { added, dup };
  }

  function recategorizeAll() {
    for (const t of db.txs) if (!t.manual) t.category = C.categorize(t, db.settings.rules);
    save();
  }

  // ---------- filters ----------
  function allMonths() { return [...new Set(db.txs.map((t) => monthOf(t.date)))].sort(); }
  function periodRange() {
    const months = allMonths();
    const p = db.settings.period;
    if (!months.length) return null;
    if (p.startsWith('m:')) return [p.slice(2), p.slice(2)];
    if (p === 'all') return [months[0], months[months.length - 1]];
    const n = +p.replace('last', '');
    return [months[Math.max(0, months.length - n)], months[months.length - 1]];
  }
  function ownerFilter(t) { const o = db.settings.owner; return o === 'all' || t.owner === o; }
  function filtered() {
    const r = periodRange(); if (!r) return [];
    return db.txs.filter((t) => { const m = monthOf(t.date); return m >= r[0] && m <= r[1] && ownerFilter(t); });
  }
  const counted = (t) => !(catMeta[t.category] || {}).excluded;
  // expenses = every counted non-income category; refunds (positive) offset their category
  const isExp = (t) => counted(t) && !catMeta[t.category].income;
  const isInc = (t) => t.amount > 0 && counted(t) && t.category === 'income';

  function renderFilters() {
    const months = allMonths();
    const ps = $('#f-period');
    ps.innerHTML = [['last1', 'חודש אחרון'], ['last3', '3 חודשים אחרונים'], ['last6', '6 חודשים אחרונים'], ['last12', '12 חודשים אחרונים'], ['all', 'הכל']]
      .map(([v, l]) => `<option value="${v}">${l}</option>`).join('') +
      (months.length ? '<optgroup label="חודש ספציפי">' + [...months].reverse().map((m) => `<option value="m:${m}">${monthLabel(m)}</option>`).join('') + '</optgroup>' : '');
    ps.value = db.settings.period;
    if (ps.value !== db.settings.period) { db.settings.period = 'last6'; ps.value = 'last6'; }
    const os = $('#f-owner');
    os.innerHTML = `<option value="all">שנינו</option><option value="a">${esc(ownerName('a'))}</option><option value="b">${esc(ownerName('b'))}</option><option value="joint">משותף</option>`;
    os.value = db.settings.owner;
  }

  // ---------- rendering ----------
  function render() {
    const empty = !db.txs.length;
    $('#empty').classList.toggle('hidden', !empty || ui.tab === 'import' || ui.tab === 'settings');
    $$('.tab').forEach((s) => s.classList.add('hidden'));
    if (!empty || ui.tab === 'import' || ui.tab === 'settings' || ui.tab === 'goals') $('#tab-' + ui.tab).classList.remove('hidden');
    $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));
    renderFilters();
    ({ dashboard: renderDashboard, insights: renderInsights, tx: renderTx, recurring: renderRecurring, budget: renderBudget, goals: renderGoals, import: renderImportHistory, settings: renderSettings })[ui.tab]();
  }

  function kpi(label, value, cls = '', sub = '') {
    return `<div class="kpi"><div class="label">${label}</div><div class="value ${cls}">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  }

  function renderDashboard() {
    const txs = filtered();
    if (!txs.length) { $('#kpis').innerHTML = '<div class="card muted">אין תנועות בתקופה ובסינון שנבחרו.</div>'; return; }
    const months = [...new Set(txs.map((t) => monthOf(t.date)))].sort();
    const inc = sum(txs.filter(isInc).map((t) => t.amount));
    const exp = -sum(txs.filter(isExp).map((t) => t.amount));
    const net = inc - exp;
    const rate = inc > 0 ? Math.round((net / inc) * 100) : null;
    $('#kpis').innerHTML = kpi('הכנסות', fmt(inc), 'pos', `${fmt(inc / months.length)} בממוצע לחודש`) +
      kpi('הוצאות', fmt(exp), 'neg', `${fmt(exp / months.length)} בממוצע לחודש`) +
      kpi('נשאר בסוף', fmt(net), net >= 0 ? 'pos' : 'neg', rate != null ? `שיעור חיסכון ${rate}%` : '') +
      kpi('תנועות', txs.length.toLocaleString('he-IL'), '', `${months.length} חודשים · ${new Set(txs.map((t) => t.source)).size} מקורות`);

    // monthly chart
    const incBy = months.map((m) => sum(txs.filter((t) => monthOf(t.date) === m && isInc(t)).map((t) => t.amount)));
    const expBy = months.map((m) => -sum(txs.filter((t) => monthOf(t.date) === m && isExp(t)).map((t) => t.amount)));
    if (ui.charts.monthly) ui.charts.monthly.destroy();
    if (window.Chart) {
      ui.charts.monthly = new Chart($('#ch-monthly'), {
        type: 'bar',
        data: { labels: months.map(monthLabel), datasets: [
          { label: 'הכנסות', data: incBy, backgroundColor: '#2d7d5a', borderRadius: 5 },
          { label: 'הוצאות', data: expBy, backgroundColor: '#c2553d', borderRadius: 5 },
        ] },
        options: { maintainAspectRatio: false, locale: 'he-IL', plugins: { legend: { position: 'bottom', rtl: true }, tooltip: { rtl: true, callbacks: { label: (c) => `${c.dataset.label}: ${fmt(c.raw)}` } } },
          scales: { y: { ticks: { callback: (v) => '₪' + (v / 1000) + 'K' }, grid: { color: '#eef0ec' } }, x: { grid: { display: false } } } },
      });
    }

    // category bars
    const byCat = {};
    txs.filter(isExp).forEach((t) => { byCat[t.category] = (byCat[t.category] || 0) - t.amount; });
    const cats = Object.entries(byCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const max = cats.length ? cats[0][1] : 1;
    $('#cat-bars').innerHTML = cats.map(([id, v]) => {
      const c = catMeta[id];
      return `<div class="bar-row" data-cat="${id}"><div class="bar-name">${c.icon} ${esc(c.name)}</div><div class="bar-track"><div class="bar-fill" style="width:${(v / max) * 100}%;background:${c.color}"></div></div><div class="bar-val">${fmt(v / months.length)}<span class="muted small">/ח'</span></div></div>`;
    }).join('') || '<p class="muted">אין הוצאות</p>';
    $$('#cat-bars .bar-row').forEach((el) => el.addEventListener('click', () => { ui.txCat = el.dataset.cat; go('tx'); }));

    // top merchants
    const byM = new Map();
    txs.filter(isExp).forEach((t) => { const k = I.merchantKey(t.desc); const e = byM.get(k) || { name: t.desc, v: 0, n: 0, cat: t.category }; e.v -= t.amount; e.n++; byM.set(k, e); });
    const top = [...byM.values()].filter((m) => m.v > 0).sort((a, b) => b.v - a.v).slice(0, 10);
    $('#top-merchants').innerHTML = `<table><tbody>${top.map((m) => `<tr><td>${catMeta[m.cat].icon} ${esc(m.name)}</td><td class="muted small">${m.n} עסקאות</td><td class="amt">${fmt(m.v)}</td></tr>`).join('')}</tbody></table>`;

    // insights preview
    const ins = I.generate(txs, db.txs.filter(ownerFilter), catMeta, db.settings.owners).slice(0, 4);
    $('#dash-insights').innerHTML = ins.map((x) => `<div class="mini-ins"><span>${x.icon} ${esc(x.title)}</span>${x.saving ? `<span class="saving">~${fmt(x.saving)}/שנה</span>` : ''}</div>`).join('') || '<p class="muted">אין כרגע תובנות.</p>';

    // owner split
    const showSplit = db.settings.owner === 'all';
    $('#owner-split-card').classList.toggle('hidden', !showSplit);
    if (showSplit) {
      const parts = ['a', 'b', 'joint'].map((o) => ({ o, v: -sum(txs.filter((t) => isExp(t) && t.owner === o).map((t) => t.amount)) })).filter((p) => p.v > 0);
      const mx = Math.max(...parts.map((p) => p.v), 1);
      const colors = { a: '#457b9d', b: '#e76f51', joint: '#2a9d8f' };
      $('#owner-split').innerHTML = '<div class="bars">' + parts.map((p) => `<div class="bar-row"><div class="bar-name">${esc(ownerName(p.o))}</div><div class="bar-track"><div class="bar-fill" style="width:${(p.v / mx) * 100}%;background:${colors[p.o]}"></div></div><div class="bar-val">${fmt(p.v / months.length)}<span class="muted small">/ח'</span></div></div>`).join('') + '</div>';
    }
  }

  function renderInsights() {
    const txs = filtered();
    const ins = I.generate(txs, db.txs.filter(ownerFilter), catMeta, db.settings.owners);
    const total = sum(ins.map((x) => x.saving || 0));
    $('#ins-hero').innerHTML = `<div class="muted" style="color:#ffffffcc">פוטנציאל חיסכון משוער</div><div class="big">${fmt(total)} בשנה</div><div style="color:#ffffffcc">כ-${fmt(total / 12)} בחודש · ${ins.length} תובנות, לפי ${txs.length} תנועות</div>`;
    const lvl = { high: 'גבוה', medium: 'בינוני', info: 'לידיעה' };
    $('#ins-list').innerHTML = ins.map((x) => `<div class="card insight ${x.level}"><div class="head"><div><h3>${x.icon} ${esc(x.title)}<span class="level ${x.level}">${lvl[x.level]}</span></h3><div>${esc(x.text)}</div></div>${x.saving ? `<div class="saving">~${fmt(x.saving)} בשנה</div>` : ''}</div><ul>${x.actions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>`).join('') || '<div class="card muted">אין מספיק נתונים לתובנות. ייבאו לפחות חודשיים או שלושה.</div>';
  }

  function catOptions(sel, withAll) {
    return (withAll ? `<option value="">כל הקטגוריות</option>` : '') + C.CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('');
  }
  function ownerOptions(sel) { return ['a', 'b', 'joint'].map((o) => `<option value="${o}" ${o === sel ? 'selected' : ''}>${esc(ownerName(o))}</option>`).join(''); }

  function renderTx() {
    $('#tx-cat').innerHTML = catOptions(ui.txCat, true);
    $('#tx-search').value = ui.txSearch; $('#tx-type').value = ui.txType;
    const q = ui.txSearch.trim().toLowerCase();
    const list = filtered().filter((t) => (!ui.txCat || t.category === ui.txCat) && (!q || (t.desc + ' ' + t.details).toLowerCase().includes(q)) &&
      (!ui.txType || (ui.txType === 'exp' ? t.amount < 0 : t.amount > 0)));
    const total = sum(list.map((t) => t.amount));
    $('#tx-summary').textContent = `${list.length} תנועות · סה"כ ${fmt(total)}`;
    $('#tx-body').innerHTML = list.slice(0, ui.txLimit).map((t) => `<tr data-id="${t.id}">
      <td>${dateLabel(t.date)}</td>
      <td class="tx-desc">${esc(t.desc)}${t.details ? `<small>${esc(t.details)}</small>` : ''}</td>
      <td class="amt ${t.amount < 0 ? 'neg' : 'pos'}">${fmt(t.amount, 2)}</td>
      <td><select class="tx-cat-sel">${catOptions(t.category)}</select></td>
      <td><select class="tx-own-sel">${ownerOptions(t.owner)}</select></td>
      <td><span class="pill">${esc(t.source)}</span></td>
      <td><button class="btn sm tx-del" title="מחק תנועה">✕</button></td></tr>`).join('');
    $('#tx-more').classList.toggle('hidden', list.length <= ui.txLimit);
  }

  function onTxChange(e) {
    const tr = e.target.closest('tr'); if (!tr) return;
    const t = db.txs.find((x) => x.id === tr.dataset.id); if (!t) return;
    if (e.target.classList.contains('tx-cat-sel')) {
      t.category = e.target.value; t.manual = true; save();
      const key = I.merchantKey(t.desc);
      const same = db.txs.filter((x) => x !== t && I.merchantKey(x.desc) === key && x.category !== t.category);
      toast(`עודכן ל"${catMeta[t.category].name}". להחיל על כל "${key}"${same.length ? ` (${same.length} נוספות)` : ''} ולזכור לפעם הבאה?`, 'כן, תזכור', () => {
        db.settings.rules = db.settings.rules.filter((r) => r.match !== key);
        db.settings.rules.unshift({ match: key, cat: t.category });
        same.forEach((x) => { x.category = t.category; x.manual = true; });
        save(); render(); toast('נשמר כלל חדש ✓');
      });
    } else if (e.target.classList.contains('tx-own-sel')) {
      t.owner = e.target.value; save();
    }
  }

  function renderRecurring() {
    const rec = I.detectRecurring(db.txs.filter(ownerFilter), catMeta);
    const st = db.settings.subsStatus;
    const active = rec.filter((r) => r.active);
    const monthly = sum(active.map((r) => r.monthly));
    const cancel = sum(active.filter((r) => st[r.key] === 'cancel').map((r) => r.annual));
    $('#rec-summary').innerHTML = kpi('הוצאות קבועות בחודש', fmt(monthly)) + kpi('בשנה', fmt(monthly * 12)) + kpi('חיסכון מביטולים שסימנתם', fmt(cancel) + '/שנה', 'pos');
    $('#rec-body').innerHTML = rec.map((r) => `<tr data-key="${esc(r.key)}" style="${r.active ? '' : 'opacity:.5'}">
      <td>${esc(r.name)}${r.owners.includes('a') && r.owners.includes('b') ? ' <span class="pill" title="משולם אצל שניכם">👯 כפול?</span>' : ''}${r.active ? '' : ' <span class="pill">לא פעיל</span>'}</td>
      <td>${catMeta[r.category].icon} ${esc(catMeta[r.category].name)}</td>
      <td class="amt">${fmt(r.monthly)}</td><td class="amt">${fmt(r.annual)}</td>
      <td>${r.owners.map(ownerName).map(esc).join(', ')}</td><td>${dateLabel(r.last)}</td>
      <td><select class="rec-sel"><option value="">—</option><option value="keep" ${st[r.key] === 'keep' ? 'selected' : ''}>✅ להשאיר</option><option value="check" ${st[r.key] === 'check' ? 'selected' : ''}>🔍 לבדוק</option><option value="cancel" ${st[r.key] === 'cancel' ? 'selected' : ''}>❌ לבטל</option></select></td></tr>`).join('') || '<tr><td colspan="7" class="muted">עדיין לא זוהו חיובים קבועים. צריך לפחות 3 חודשים של נתונים.</td></tr>';
  }

  function budgetMonth() {
    const p = db.settings.period;
    if (p.startsWith('m:')) return p.slice(2);
    const ms = allMonths(); return ms[ms.length - 1];
  }
  function renderBudget() {
    const m = budgetMonth(); if (!m) return;
    const ms = allMonths(); const idx = ms.indexOf(m); const prev = ms.slice(Math.max(0, idx - 3), idx);
    const today = new Date(); const isCurrent = m === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const dim = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
    const frac = isCurrent ? today.getDate() / dim : 1;
    $('#budget-title').textContent = `תקציב ${monthLabel(m)}` + (isCurrent ? ` (עברו ${Math.round(frac * 100)}% מהחודש)` : '');
    const txs = db.txs.filter((t) => ownerFilter(t) && isExp(t));
    const spent = (c, mm) => -sum(txs.filter((t) => t.category === c && monthOf(t.date) === mm).map((t) => t.amount));
    let totB = 0, totS = 0;
    const rows = expenseCats.map((c) => {
      const s = spent(c.id, m); const avg = prev.length ? sum(prev.map((pm) => spent(c.id, pm))) / prev.length : 0;
      const b = +db.settings.budgets[c.id] || 0; totB += b; totS += s;
      if (!b && !s && !avg) return '';
      const pct = b ? s / b : 0;
      const cls = pct > 1 ? 'over' : pct > 0.85 ? 'warn' : '';
      const forecast = isCurrent && b ? Math.min(1, (s / frac) / b) : null;
      const status = b ? (pct > 1 ? `<span class="neg">חריגה של ${fmt(s - b)}</span>` : `נשארו ${fmt(b - s)}`) + (isCurrent && s / frac > b && pct <= 1 ? ' · <span class="neg">בקצב הזה תחרגו</span>' : '') : `<span class="muted">ממוצע ${fmt(avg)}</span>`;
      return `<div class="budget-row" data-cat="${c.id}"><div>${c.icon} ${esc(c.name)}</div>
        <div><div class="prog"><div class="${cls}" style="width:${Math.min(100, pct * 100)}%"></div>${forecast != null ? `<span class="forecast" style="inset-inline-start:${forecast * 100}%"></span>` : ''}</div>
        <div class="small muted">${fmt(s)} ${b ? 'מתוך ' + fmt(b) : ''} · ${status}</div></div>
        <div class="row gap"><input type="number" min="0" step="50" class="budget-in" value="${b || ''}" placeholder="תקציב ₪"><span class="small muted">ממוצע: ${fmt(avg)}</span></div></div>`;
    }).join('');
    $('#budget-list').innerHTML = `<div class="kpis small">${kpi('תקציב כולל', fmt(totB))}${kpi('הוצא', fmt(totS), totB && totS > totB ? 'neg' : '')}${kpi('נשאר', fmt(totB - totS), totB - totS >= 0 ? 'pos' : 'neg')}</div>` + rows;
  }

  function renderGoals() {
    const g = db.settings.goals;
    const now = new Date();
    $('#goal-list').innerHTML = g.map((x, i) => {
      const [y, m] = x.date.split('-').map(Number);
      const monthsLeft = Math.max(1, (y - now.getFullYear()) * 12 + (m - (now.getMonth() + 1)));
      const pct = Math.min(1, x.saved / x.target);
      return `<div class="goal" data-i="${i}"><div class="row between"><b>${esc(x.name)}</b><button class="btn sm goal-del">✕</button></div>
        <div class="prog"><div style="width:${pct * 100}%"></div></div>
        <div class="row between wrap small"><span>${fmt(x.saved)} מתוך ${fmt(x.target)} (${Math.round(pct * 100)}%) · עד ${monthLabel(x.date)}</span>
        <span>${pct >= 1 ? '🎉 הושג!' : `צריך לחסוך <b>${fmt((x.target - x.saved) / monthsLeft)}</b> בחודש`}</span>
        <label>עדכון נחסך: <input type="number" class="goal-saved" value="${x.saved}" style="width:110px"></label></div></div>`;
    }).join('') || '<p class="muted">עדיין אין יעדים. מומלץ להתחיל מקרן חירום של 3 עד 6 חודשי הוצאות.</p>';
  }

  function renderImportHistory() {
    $('#import-history').innerHTML = db.imports.length ? `<table><thead><tr><th>קובץ</th><th>מקור</th><th>של מי</th><th>תנועות</th><th>מתי</th><th></th></tr></thead><tbody>${[...db.imports].reverse().map((im) => `<tr data-id="${im.id}"><td>${esc(im.file)}</td><td>${esc(im.source)}</td><td>${esc(ownerName(im.owner))}</td><td>${im.count}</td><td>${new Date(im.at).toLocaleDateString('he-IL')}</td><td><button class="btn sm imp-del">מחק ייבוא</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">עוד לא יובאו קבצים.</p>';
  }

  function renderSettings() {
    $('#s-owner-a').value = db.settings.owners.a; $('#s-owner-b').value = db.settings.owners.b;
    $('#rule-cat').innerHTML = catOptions('other');
    $('#rules-list').innerHTML = db.settings.rules.length ? `<table><tbody>${db.settings.rules.map((r, i) => `<tr data-i="${i}"><td>"${esc(r.match)}"</td><td>← ${catMeta[r.cat].icon} ${esc(catMeta[r.cat].name)}</td><td><button class="btn sm rule-del">✕</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted small">אין כללים עדיין.</p>';
  }

  // ---------- import flow ----------
  const pending = []; // {file, an, opts}
  async function handleFiles(files) {
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer();
        const sheets = P.parseWorkbook(new Uint8Array(buf), f.name);
        if (!sheets.length) { toast(`לא זיהיתי טבלת תנועות בקובץ "${f.name}". ודאו שיש עמודות תאריך, תיאור וסכום.`); continue; }
        for (const an of sheets) pending.push({ id: uid(), file: f.name, an, opts: { owner: guessOwner(an.source), source: an.source, flipSign: false } });
      } catch (e) { console.error(e); toast(`שגיאה בקריאת "${f.name}": ${e.message}`); }
    }
    renderPending();
  }
  function guessOwner(source) {
    const prev = [...db.imports].reverse().find((i) => i.source === source);
    return prev ? prev.owner : 'a';
  }
  function colSelect(name, label, an, val) {
    return `<label>${label}<select data-col="${name}"><option value="-1">—</option>${an.header.map((h, i) => `<option value="${i}" ${i === val ? 'selected' : ''}>${esc(h || 'עמודה ' + (i + 1))}</option>`).join('')}</select></label>`;
  }
  function renderPending() {
    const box = $('#import-preview');
    if (!pending.length) { box.innerHTML = ''; return; }
    box.innerHTML = (pending.length > 1 ? `<div class="row gap" style="margin-top:1rem"><button class="btn primary" id="imp-all">ייבא את כל ${pending.length} הקבצים</button></div>` : '') +
      pending.map((p) => {
        const rows = P.extract(p.an, p.opts);
        const c = p.an.cols;
        const exp = -sum(rows.filter((r) => r.amount < 0).map((r) => r.amount));
        const sample = rows.slice(0, 6).map((r) => ({ ...r, kind: p.an.kind, category: C.categorize({ ...r, kind: p.an.kind }, db.settings.rules) }));
        const range = rows.length ? `${dateLabel(rows.map((r) => r.date).sort()[0])} – ${dateLabel(rows.map((r) => r.date).sort().pop())}` : '';
        return `<div class="preview" data-id="${p.id}">
          <div class="row between wrap"><b>📄 ${esc(p.file)}${p.an.sheetName && p.an.sheetName !== 'Sheet1' ? ` · ${esc(p.an.sheetName)}` : ''}</b>
            <span class="muted small">זוהה: ${p.an.kind === 'card' ? 'כרטיס אשראי' : 'חשבון בנק'} · ${rows.length} תנועות ${range ? '· ' + range : ''} · הוצאות ${fmt(exp)}</span></div>
          <div class="map">
            <label>מקור<input data-opt="source" value="${esc(p.opts.source)}"></label>
            <label>של מי<select data-opt="owner">${ownerOptions(p.opts.owner)}</select></label>
            ${colSelect('date', 'עמודת תאריך', p.an, c.date)}${colSelect('desc', 'עמודת תיאור', p.an, c.desc)}
            ${c.debit >= 0 || c.credit >= 0 ? colSelect('debit', 'עמודת חובה', p.an, c.debit) + colSelect('credit', 'עמודת זכות', p.an, c.credit) : colSelect('charge', 'עמודת סכום', p.an, c.charge)}
            <label>סוג<select data-opt="kind"><option value="bank" ${p.an.kind === 'bank' ? 'selected' : ''}>חשבון בנק</option><option value="card" ${p.an.kind === 'card' ? 'selected' : ''}>כרטיס אשראי</option></select></label>
            <label class="row gap" style="flex-direction:row;align-items:center"><input type="checkbox" data-opt="flipSign" ${p.opts.flipSign ? 'checked' : ''}> הפוך סימן (הוצאות מופיעות כהכנסות)</label>
          </div>
          <table><thead><tr><th>תאריך</th><th>תיאור</th><th>סכום</th><th>קטגוריה</th></tr></thead><tbody>
          ${sample.map((r) => `<tr><td>${dateLabel(r.date)}</td><td>${esc(r.desc)}</td><td class="amt ${r.amount < 0 ? 'neg' : 'pos'}">${fmt(r.amount, 2)}</td><td>${catMeta[r.category].icon} ${esc(catMeta[r.category].name)}</td></tr>`).join('')}
          </tbody></table>
          <div class="row gap" style="margin-top:.6rem"><button class="btn primary imp-go">ייבא ${rows.length} תנועות</button><button class="btn imp-skip">דלג</button></div></div>`;
      }).join('');
  }
  function commitPending(id) {
    const i = pending.findIndex((p) => p.id === id); if (i < 0) return { added: 0, dup: 0 };
    const p = pending[i];
    const rows = P.extract(p.an, p.opts);
    const res = addTransactions(rows, { owner: p.opts.owner, source: p.opts.source, kind: p.an.kind, file: p.file });
    pending.splice(i, 1);
    return res;
  }
  function afterImport(res) {
    renderPending(); render();
    toast(`יובאו ${res.added} תנועות חדשות` + (res.dup ? ` · ${res.dup} כפילויות דולגו` : ''));
  }

  // ---------- backup ----------
  async function deriveKey(pass, salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function exportBackup() {
    const pass = $('#backup-pass').value;
    let payload = JSON.stringify(db), name = `family-finance-backup-${new Date().toISOString().slice(0, 10)}`;
    if (pass) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(pass, salt);
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(payload)));
      // chunked base64 to avoid call-stack limits
      let bin = ''; for (let i = 0; i < ct.length; i += 8192) bin += String.fromCharCode(...ct.subarray(i, i + 8192));
      payload = JSON.stringify({ ffEncrypted: 1, salt: b64(salt), iv: b64(iv), data: btoa(bin) });
      name += '-encrypted';
    }
    download(name + '.json', payload, 'application/json');
  }
  async function importBackup(file) {
    try {
      let obj = JSON.parse(await file.text());
      if (obj.ffEncrypted) {
        const pass = $('#backup-pass').value || prompt('הקובץ מוצפן. הזינו סיסמה:');
        if (!pass) return;
        const key = await deriveKey(pass, unb64(obj.salt));
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.data));
        obj = JSON.parse(new TextDecoder().decode(pt));
      }
      if (!obj.txs) throw new Error('קובץ לא תקין');
      if (db.txs.length && confirm('למזג עם הנתונים הקיימים? (ביטול = להחליף את כל הנתונים)')) {
        const have = new Set(db.txs.map((t) => t.hash)); let n = 0;
        obj.txs.forEach((t) => { if (!have.has(t.hash)) { db.txs.push(t); n++; } });
        db.imports.push(...(obj.imports || []).filter((im) => !db.imports.some((x) => x.id === im.id)));
        db.txs.sort((a, b) => (a.date < b.date ? 1 : -1));
        toast(`מוזגו ${n} תנועות`);
      } else { db = Object.assign(blank(), obj, { settings: Object.assign(blank().settings, obj.settings) }); toast('הגיבוי שוחזר'); }
      save(); render();
    } catch (e) { toast('שחזור נכשל: ' + (e.name === 'OperationError' ? 'סיסמה שגויה' : e.message)); }
  }
  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function exportCsv() {
    const rows = [['תאריך', 'תיאור', 'פירוט', 'סכום', 'קטגוריה', 'של מי', 'מקור']].concat(filtered().map((t) => [t.date, t.desc, t.details, t.amount, catMeta[t.category].name, ownerName(t.owner), t.source]));
    const csv = '\ufeff' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    download('transactions.csv', csv, 'text/csv;charset=utf-8');
  }

  // ---------- misc ----------
  let toastTimer;
  function toast(msg, actionLabel, action) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>` + (actionLabel ? `<button id="toast-act">${esc(actionLabel)}</button>` : '');
    el.classList.remove('hidden');
    if (action) $('#toast-act').addEventListener('click', () => { el.classList.add('hidden'); action(); });
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add('hidden'), actionLabel ? 9000 : 4000);
  }
  function go(tab) { ui.tab = tab; ui.txLimit = 150; render(); window.scrollTo(0, 0); }

  // ---------- events ----------
  function bind() {
    $('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); });
    document.addEventListener('click', (e) => { const g = e.target.closest('[data-goto]'); if (g) go(g.dataset.goto); });
    $('#f-period').addEventListener('change', (e) => { db.settings.period = e.target.value; save(); render(); });
    $('#f-owner').addEventListener('change', (e) => { db.settings.owner = e.target.value; save(); render(); });
    $('#btn-demo').addEventListener('click', () => {
      const raw = window.FFDemo.generate();
      const groups = {};
      raw.forEach((r) => { const k = r.source + '|' + r.owner + '|' + r.kind; (groups[k] = groups[k] || []).push(r); });
      Object.values(groups).forEach((g) => addTransactions(g, { owner: g[0].owner, source: g[0].source, kind: g[0].kind, file: 'נתוני דוגמה' }));
      toast('נטענו נתוני דוגמה. אפשר למחוק אותם בלשונית "ייבוא" ← היסטוריה.'); go('dashboard');
    });

    // transactions
    $('#tx-search').addEventListener('input', (e) => { ui.txSearch = e.target.value; ui.txLimit = 150; renderTx(); });
    $('#tx-cat').addEventListener('change', (e) => { ui.txCat = e.target.value; renderTx(); });
    $('#tx-type').addEventListener('change', (e) => { ui.txType = e.target.value; renderTx(); });
    $('#tx-more').addEventListener('click', () => { ui.txLimit += 300; renderTx(); });
    $('#tx-body').addEventListener('change', onTxChange);
    $('#tx-body').addEventListener('click', (e) => {
      if (!e.target.classList.contains('tx-del')) return;
      const id = e.target.closest('tr').dataset.id; const i = db.txs.findIndex((t) => t.id === id);
      if (i >= 0) { const [t] = db.txs.splice(i, 1); save(); renderTx(); toast('התנועה נמחקה', 'בטל', () => { db.txs.push(t); db.txs.sort((a, b) => (a.date < b.date ? 1 : -1)); save(); renderTx(); }); }
    });

    // recurring
    $('#rec-body').addEventListener('change', (e) => {
      if (!e.target.classList.contains('rec-sel')) return;
      const key = e.target.closest('tr').dataset.key;
      if (e.target.value) db.settings.subsStatus[key] = e.target.value; else delete db.settings.subsStatus[key];
      save(); renderRecurring();
    });

    // budget
    $('#budget-list').addEventListener('change', (e) => {
      if (!e.target.classList.contains('budget-in')) return;
      const c = e.target.closest('.budget-row').dataset.cat; const v = +e.target.value;
      if (v > 0) db.settings.budgets[c] = v; else delete db.settings.budgets[c];
      save(); renderBudget();
    });
    $('#budget-suggest').addEventListener('click', () => {
      const ms = allMonths(); const last3 = ms.slice(-4, -1).length ? ms.slice(-4, -1) : ms.slice(-3);
      const txs = db.txs.filter((t) => ownerFilter(t) && isExp(t) && last3.includes(monthOf(t.date)));
      expenseCats.forEach((c) => {
        const avg = -sum(txs.filter((t) => t.category === c.id).map((t) => t.amount)) / (last3.length || 1);
        if (avg > 0) db.settings.budgets[c.id] = Math.max(50, Math.round((avg * 0.9) / 50) * 50);
      });
      save(); renderBudget(); toast('הוצע תקציב לפי ממוצע 3 החודשים האחרונים, פחות 10%. אפשר לערוך כל שורה.');
    });

    // goals
    $('#goal-form').addEventListener('submit', (e) => {
      e.preventDefault(); const f = new FormData(e.target);
      db.settings.goals.push({ name: f.get('name'), target: +f.get('target'), saved: +f.get('saved') || 0, date: f.get('date') });
      e.target.reset(); save(); renderGoals();
    });
    $('#goal-list').addEventListener('click', (e) => { if (e.target.classList.contains('goal-del')) { db.settings.goals.splice(+e.target.closest('.goal').dataset.i, 1); save(); renderGoals(); } });
    $('#goal-list').addEventListener('change', (e) => { if (e.target.classList.contains('goal-saved')) { db.settings.goals[+e.target.closest('.goal').dataset.i].saved = +e.target.value || 0; save(); renderGoals(); } });

    // import
    const drop = $('#drop');
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => handleFiles([...e.dataTransfer.files]));
    $('#file-input').addEventListener('change', (e) => { handleFiles([...e.target.files]); e.target.value = ''; });
    $('#import-preview').addEventListener('change', (e) => {
      const box = e.target.closest('.preview'); if (!box) return;
      const p = pending.find((x) => x.id === box.dataset.id); if (!p) return;
      if (e.target.dataset.col) p.an.cols[e.target.dataset.col] = +e.target.value;
      if (e.target.dataset.opt === 'kind') p.an.kind = e.target.value;
      else if (e.target.dataset.opt === 'flipSign') p.opts.flipSign = e.target.checked;
      else if (e.target.dataset.opt) p.opts[e.target.dataset.opt] = e.target.value;
      if (e.target.dataset.opt !== 'source') renderPending();
    });
    $('#import-preview').addEventListener('click', (e) => {
      if (e.target.id === 'imp-all') {
        const tot = { added: 0, dup: 0 };
        [...pending].forEach((p) => { const r = commitPending(p.id); tot.added += r.added; tot.dup += r.dup; });
        return afterImport(tot);
      }
      const box = e.target.closest('.preview'); if (!box) return;
      if (e.target.classList.contains('imp-go')) afterImport(commitPending(box.dataset.id));
      if (e.target.classList.contains('imp-skip')) { pending.splice(pending.findIndex((p) => p.id === box.dataset.id), 1); renderPending(); }
    });
    $('#import-history').addEventListener('click', (e) => {
      if (!e.target.classList.contains('imp-del')) return;
      const id = e.target.closest('tr').dataset.id;
      if (!confirm('למחוק את כל התנועות שהגיעו מהייבוא הזה?')) return;
      db.txs = db.txs.filter((t) => t.importId !== id); db.imports = db.imports.filter((i) => i.id !== id);
      save(); render();
    });

    // settings
    $('#s-owner-a').addEventListener('change', (e) => { db.settings.owners.a = e.target.value || 'בן/בת זוג 1'; save(); renderFilters(); });
    $('#s-owner-b').addEventListener('change', (e) => { db.settings.owners.b = e.target.value || 'בן/בת זוג 2'; save(); renderFilters(); });
    $('#rule-form').addEventListener('submit', (e) => {
      e.preventDefault(); const f = new FormData(e.target);
      db.settings.rules.unshift({ match: String(f.get('match')).trim().toLowerCase(), cat: f.get('cat') });
      recategorizeAll(); e.target.reset(); renderSettings(); toast('הכלל נוסף והוחל על התנועות');
    });
    $('#rules-list').addEventListener('click', (e) => { if (e.target.classList.contains('rule-del')) { db.settings.rules.splice(+e.target.closest('tr').dataset.i, 1); recategorizeAll(); renderSettings(); } });
    $('#btn-export').addEventListener('click', exportBackup);
    $('#backup-file').addEventListener('change', (e) => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ''; });
    $('#btn-export-csv').addEventListener('click', exportCsv);
    $('#btn-wipe').addEventListener('click', () => { if (confirm('למחוק את כל הנתונים מהדפדפן הזה? מומלץ לייצא גיבוי קודם.')) { db = blank(); save(); go('import'); } });
  }

  bind();
  if (!db.txs.length) ui.tab = 'dashboard';
  render();
  window.FFApp = { get db() { return db; }, addTransactions, render };
})();
