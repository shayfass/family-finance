/* Parser for Israeli bank & credit-card exports (Hapoalim, Leumi, Discount, Mizrahi,
 * Isracard, Cal, Max, generic CSV). Runs fully in the browser (and in Node for tests).
 * Requires SheetJS (XLSX) to be available globally. */
(function (root) {
  'use strict';

  const norm = (s) => String(s == null ? '' : s).replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/["'״׳`]/g, '').replace(/\s+/g, ' ').trim();

  // Candidate header keywords, ordered by preference (earlier = better)
  const H = {
    date: ['תאריך עסקה', 'תאריך רכישה', 'תאריך העסקה', 'תאריך פעולה', 'תאריך', 'date'],
    desc: ['שם בית העסק', 'שם בית עסק', 'בית העסק', 'בית עסק', 'שם העסק', 'תיאור התנועה', 'תיאור', 'תאור', 'הפעולה', 'סוג פעולה', 'סוג תנועה', 'תנועה', 'פרטים', 'אסמכתא ותיאור', 'description', 'merchant'],
    charge: ['סכום חיוב', 'סכום החיוב', 'סכום לחיוב', 'חיוב בשח', 'סכום חיוב בשח', 'סכום בשח', 'סכום', 'amount', 'זכות/חובה', 'חובה/זכות'],
    debit: ['בחובה', 'חובה', 'debit'],
    credit: ['בזכות', 'זכות', 'credit'],
    details: ['פירוט נוסף', 'פרטים נוספים', 'הערות', 'פרטים', 'ענף', 'קטגוריה'],
    valueDate: ['תאריך ערך', 'תאריך חיוב'],
  };
  const CARD_HINTS = ['בית עסק', 'בית העסק', 'סכום חיוב', 'סכום עסקה', 'מועד חיוב', 'כרטיס', 'סוג עסקה', 'ענף'];
  const SKIP_ROW = /^(סה"?כ|סהכ|סך הכל|total|יתרה|עסקאות בחו|עסקאות בארץ)/i;

  function fuzzy(h, k) {
    if (!h) return false;
    if (k.length <= 4) { // short keys (חובה/זכות/סכום) must be a whole word
      return h.split(/[\s/()]+/).includes(k) && !(k === 'חובה' && h.includes('זכות')) && !(k === 'זכות' && h.includes('חובה'));
    }
    return h.includes(k);
  }
  function matchCol(header, keys, used) {
    // keys are in preference order: for each key try an exact header, then a header containing it
    for (const k of keys) {
      for (let i = 0; i < header.length; i++) if (!used.has(i) && header[i] === k) return i;
      for (let i = 0; i < header.length; i++) if (!used.has(i) && fuzzy(header[i], k)) return i;
    }
    return -1;
  }

  function detectColumns(headerRow) {
    const header = headerRow.map((c) => norm(c).toLowerCase());
    const used = new Set();
    const pick = (name, keys) => { const i = matchCol(header, keys, used); if (i >= 0) used.add(i); return i; };
    // value date first so it doesn't steal "date" if a better date exists
    const cols = {};
    cols.date = pick('date', H.date.filter((k) => k !== 'תאריך'));
    cols.valueDate = pick('valueDate', H.valueDate);
    if (cols.date < 0) cols.date = pick('date', ['תאריך', 'date']);
    if (cols.date < 0 && cols.valueDate >= 0) { cols.date = cols.valueDate; cols.valueDate = -1; }
    cols.desc = pick('desc', H.desc);
    cols.debit = pick('debit', H.debit);
    cols.credit = pick('credit', H.credit);
    if (cols.debit >= 0 && cols.credit >= 0) cols.charge = -1;
    else {
      if (cols.debit >= 0) { used.delete(cols.debit); cols.debit = -1; }
      if (cols.credit >= 0) { used.delete(cols.credit); cols.credit = -1; }
      cols.charge = pick('charge', H.charge);
    }
    cols.details = pick('details', H.details);
    return cols;
  }

  function scoreHeader(row) {
    const cells = row.map((c) => norm(c));
    const joined = cells.join('|');
    let s = 0;
    if (/תאריך|date/i.test(joined)) s += 2;
    if (/סכום|חובה|זכות|amount/i.test(joined)) s += 2;
    if (/תיאור|תאור|בית עסק|בית העסק|פעולה|פרטים|description/i.test(joined)) s += 2;
    // header rows are mostly text
    const nonEmpty = cells.filter(Boolean);
    if (nonEmpty.length >= 3 && nonEmpty.every((c) => isNaN(Number(c.replace(/,/g, ''))))) s += 1;
    return s;
  }

  function parseAmount(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/[₪$€£]|ש"ח|שח|ils|nis/gi, '').replace(/,/g, '').trim();
    if (!s) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
    if (/^-/.test(s)) { neg = !neg; s = s.slice(1); }
    s = s.replace(/\s+/g, '');
    if (!/^\d*\.?\d+$/.test(s)) return null;
    const n = parseFloat(s);
    return neg ? -n : n;
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(y, m, d) {
    if (y < 100) y += 2000;
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
    return `${y}-${pad(m)}-${pad(d)}`;
  }
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v)) {
      // SheetJS cellDates gives local-midnight dates; add 12h to dodge TZ edge cases
      const d = new Date(v.getTime() + 12 * 3600e3);
      return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
    }
    if (typeof v === 'number') {
      if (v > 20000 && v < 80000) { // Excel serial
        const d = new Date(Math.round((v - 25569) * 86400e3));
        return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      }
      return null;
    }
    const s = norm(v);
    let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) return iso(+m[3], +m[2], +m[1]);
    m = s.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/);
    if (m) return iso(+m[1], +m[2], +m[3]);
    return null;
  }

  function sheetToRows(ws) {
    return root.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
  }

  /** Analyse a single sheet; returns null if it doesn't look like transactions. */
  function analyseSheet(rows, sheetName) {
    let best = { idx: -1, score: 0 };
    const limit = Math.min(rows.length, 40);
    for (let i = 0; i < limit; i++) {
      const sc = scoreHeader(rows[i] || []);
      if (sc > best.score) best = { idx: i, score: sc };
    }
    if (best.idx < 0 || best.score < 4) return null;
    const header = rows[best.idx].map((c) => norm(c));
    const cols = detectColumns(header);
    if (cols.date < 0 || (cols.charge < 0 && cols.debit < 0)) return null;
    const joined = header.join('|');
    const looksCard = CARD_HINTS.some((h) => joined.includes(h)) && cols.debit < 0;
    return { sheetName, headerIdx: best.idx, header, cols, kind: looksCard ? 'card' : 'bank', rows };
  }

  /** Turn analysed sheet + (possibly user-edited) mapping into transactions. */
  function extract(an, opts) {
    const { cols, kind } = an;
    const flip = opts && opts.flipSign;
    const out = [];
    let curHeaderCols = cols;
    for (let i = an.headerIdx + 1; i < an.rows.length; i++) {
      const r = an.rows[i];
      if (!r || !r.length) continue;
      // Card exports often contain several tables (domestic / abroad) with repeated headers
      if (scoreHeader(r) >= 5 && !parseDate(r[curHeaderCols.date])) {
        const c2 = detectColumns(r.map((c) => norm(c)));
        if (c2.date >= 0 && (c2.charge >= 0 || c2.debit >= 0)) curHeaderCols = c2;
        continue;
      }
      const c = curHeaderCols;
      const date = parseDate(r[c.date]);
      if (!date) continue;
      const desc = norm(c.desc >= 0 ? r[c.desc] : '') || '(ללא תיאור)';
      if (SKIP_ROW.test(desc)) continue;
      let amount;
      if (c.debit >= 0 || c.credit >= 0) {
        const d = parseAmount(c.debit >= 0 ? r[c.debit] : null) || 0;
        const cr = parseAmount(c.credit >= 0 ? r[c.credit] : null) || 0;
        if (!d && !cr) continue;
        amount = cr - Math.abs(d);
      } else {
        const a = parseAmount(r[c.charge]);
        if (a == null || a === 0) continue;
        // card exports list purchases as positive numbers (refunds negative)
        amount = kind === 'card' ? -a : a;
      }
      if (flip) amount = -amount;
      const details = c.details >= 0 ? norm(r[c.details]) : '';
      out.push({ date, desc, amount: Math.round(amount * 100) / 100, details });
    }
    return out;
  }

  function guessSource(fileName, an) {
    const f = (fileName || '').toLowerCase() + ' ' + (an ? an.rows.slice(0, an.headerIdx + 1).flat().join(' ') : '');
    const map = [
      [/isracard|ישראכרט|אמריקן|amex/i, 'ישראכרט'], [/\bcal\b|כאל|visa ?cal|ויזה כאל/i, 'כאל'],
      [/\bmax\b|מקס|לאומי קארד|leumi ?card/i, 'מקס'], [/poalim|hapoalim|הפועלים/i, 'בנק הפועלים'],
      [/leumi|לאומי/i, 'בנק לאומי'], [/discount|דיסקונט/i, 'בנק דיסקונט'], [/mizrahi|tefahot|מזרחי|טפחות/i, 'מזרחי טפחות'],
    ];
    for (const [re, name] of map) if (re.test(f)) return name;
    return an && an.kind === 'card' ? 'כרטיס אשראי' : 'חשבון בנק';
  }

  /** Parse an ArrayBuffer (xlsx/xls/csv/html-xls) → array of analysed sheets. */
  function parseWorkbook(buf, fileName) {
    let wb;
    const isCsv = /\.csv$/i.test(fileName || '');
    if (isCsv) {
      let text = new TextDecoder('utf-8').decode(buf);
      if (text.includes('\ufffd')) { try { text = new TextDecoder('windows-1255').decode(buf); } catch (e) { /* ignore */ } }
      wb = root.XLSX.read(text, { type: 'string', cellDates: true, raw: false });
    } else {
      wb = root.XLSX.read(buf, { type: 'array', cellDates: true });
    }
    const res = [];
    for (const name of wb.SheetNames) {
      const an = analyseSheet(sheetToRows(wb.Sheets[name]), name);
      if (an) { an.source = guessSource(fileName, an); res.push(an); }
    }
    return res;
  }

  const api = { parseWorkbook, analyseSheet, extract, detectColumns, parseAmount, parseDate, guessSource, norm };
  root.FFParser = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
