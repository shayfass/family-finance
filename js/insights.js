/* Savings insights & recurring-charge detection. Pure functions over transactions. */
(function (root) {
  'use strict';
  const Cat = root.FFCat;

  const monthOf = (d) => d.slice(0, 7);
  const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const has = (tx, list) => { const t = ' ' + Cat.normKey(tx.desc + ' ' + (tx.details || '')) + ' '; return list.some((k) => t.includes(k)); };

  function merchantKey(desc) {
    let k = Cat.normKey(desc).replace(/[^\p{L}\p{N}\s.&]/gu, ' ').replace(/\s+/g, ' ').trim();
    return k.split(' ').slice(0, 3).join(' ');
  }

  /** Detect recurring charges (subscriptions / fixed costs). */
  function detectRecurring(txs, catMeta) {
    const groups = new Map();
    for (const t of txs) {
      if (t.amount >= 0) continue;
      const meta = catMeta[t.category];
      if (meta && meta.excluded) continue;
      if (['food', 'dining', 'cash', 'transfers', 'shopping'].includes(t.category)) continue;
      const key = merchantKey(t.desc);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    const lastDate = txs.reduce((m, t) => (t.date > m ? t.date : m), '0000');
    const out = [];
    for (const [key, list] of groups) {
      const months = new Set(list.map((t) => monthOf(t.date)));
      if (months.size < 3) continue;
      const amts = list.map((t) => -t.amount);
      const med = median(amts);
      const close = amts.filter((a) => Math.abs(a - med) <= Math.max(med * 0.2, 5)).length;
      if (close / amts.length < 0.7) continue;
      // monthly-ish: roughly one charge per month per owner
      const perMonth = list.length / months.size;
      if (perMonth > 2.5) continue;
      const owners = [...new Set(list.map((t) => t.owner))];
      const last = list.reduce((m, t) => (t.date > m ? t.date : m), '0000');
      const daysSince = (new Date(lastDate) - new Date(last)) / 864e5;
      const monthly = med * Math.min(perMonth, owners.length || 1);
      out.push({
        key, name: list[list.length - 1].desc, category: list[0].category, owners,
        monthly: Math.round(monthly), annual: Math.round(monthly * 12), months: months.size,
        last, active: daysSince <= 45, count: list.length,
      });
    }
    return out.sort((a, b) => b.annual - a.annual);
  }

  function byMonth(txs) {
    const m = new Map();
    for (const t of txs) { const k = monthOf(t.date); if (!m.has(k)) m.set(k, []); m.get(k).push(t); }
    return m;
  }

  /**
   * txs: transactions in the analysed period (already owner-filtered), excluding nothing.
   * allTxs: full history (for baselines). catMeta: id -> category meta.
   */
  function generate(txs, allTxs, catMeta, owners) {
    const ins = [];
    const counted = txs.filter((t) => !(catMeta[t.category] || {}).excluded);
    const exp = counted.filter((t) => !(catMeta[t.category] || {}).income);
    const inc = counted.filter((t) => t.amount > 0 && t.category === 'income');
    const months = new Set(txs.map((t) => monthOf(t.date))).size || 1;
    const totalExp = -sum(exp.map((t) => t.amount));
    const totalInc = sum(inc.map((t) => t.amount));
    const catSum = (id) => -sum(exp.filter((t) => t.category === id).map((t) => t.amount));
    const perMonth = (v) => v / months;
    const fmt = (n) => '₪' + Math.round(n).toLocaleString('he-IL');

    if (!txs.length) return ins;

    // 1. Bank fees & interest
    const fees = exp.filter((t) => t.category === 'fees');
    if (fees.length) {
      const total = -sum(fees.map((t) => t.amount));
      const overdraft = fees.filter((t) => has(t, ['ריבית חובה', 'ריבית על', 'ריבית פיגורים', 'ריבית']));
      const cardFee = fees.filter((t) => has(t, ['דמי כרטיס']));
      const fx = fees.filter((t) => has(t, ['המרה', 'מט"ח', 'מטח', 'חו"ל', 'חול']));
      const actions = ['בקשו מהבנק לעבור ל"מסלול בסיסי" או מסלול דיגיטלי, והשוו לפי מחשבון העמלות של בנק ישראל.', 'פעולות בערוצים דיגיטליים זולות מפעולות בפקיד.'];
      if (cardFee.length) actions.push(`דמי כרטיס (${fmt(-sum(cardFee.map((t) => t.amount)))}): אפשר לבקש ויתור. חברות האשראי מוותרות על זה לעיתים קרובות, במיוחד אם מאיימים לעזוב.`);
      if (fx.length) actions.push(`עמלות מט"ח והמרה (${fmt(-sum(fx.map((t) => t.amount)))}): לקניות בחו"ל עדיף כרטיס בלי עמלת המרה, או ארנק דיגיטלי במט"ח.`);
      ins.push({
        id: 'fees', level: overdraft.length ? 'high' : 'medium', icon: '🏦',
        title: `שילמתם ${fmt(total)} עמלות וריביות לבנק ולחברות האשראי`,
        text: `ממוצע של ${fmt(perMonth(total))} בחודש, כ-${fmt(perMonth(total) * 12)} בשנה.` + (overdraft.length ? ` מתוכם ${fmt(-sum(overdraft.map((t) => t.amount)))} ריבית. ריבית על מינוס היא בדרך כלל הכסף הכי יקר שתשלמו.` : ''),
        saving: Math.round(perMonth(total) * 12 * (overdraft.length ? 0.8 : 0.5)), actions,
      });
    }

    // 2. Subscriptions & duplicates between partners
    const rec = detectRecurring(allTxs, catMeta).filter((r) => r.active);
    const subs = rec.filter((r) => r.category === 'subs');
    const dupSubs = rec.filter((r) => r.owners.includes('a') && r.owners.includes('b'));
    if (subs.length) {
      const annual = sum(subs.map((s) => s.annual));
      const streaming = subs.filter((s) => /netflix|נטפליקס|disney|דיסני|prime|hbo|apple tv|yes|הוט|spotify|ספוטיפיי|youtube/.test(s.key));
      const actions = ['עברו על הרשימה בלשונית "קבועים ומנויים" וסמנו מה לבטל.', 'רוב השירותים מאפשרים להשהות ולחזור מאוחר יותר בלי לאבד את ההגדרות.'];
      if (streaming.length >= 3) actions.push(`יש לכם ${streaming.length} שירותי סטרימינג/מוזיקה. שיטת "רוטציה" (שירות אחד או שניים בכל פעם) חוסכת בערך חצי.`);
      ins.push({
        id: 'subs', level: subs.length >= 5 ? 'medium' : 'info', icon: '📺',
        title: `${subs.length} מנויים דיגיטליים פעילים, ${fmt(annual)} בשנה`,
        text: subs.slice(0, 6).map((s) => `${s.name} (${fmt(s.monthly)}/חודש)`).join(' · '),
        saving: Math.round(streaming.length >= 3 ? sum(streaming.map((s) => s.annual)) / 2 : annual * 0.2), actions,
      });
    }
    if (dupSubs.length) {
      const save = sum(dupSubs.map((d) => d.annual / 2));
      ins.push({
        id: 'dups', level: 'high', icon: '👯',
        title: dupSubs.length === 1 ? 'חיוב קבוע אחד משולם אצל שניכם' : `${dupSubs.length} חיובים קבועים משולמים אצל שניכם`,
        text: `נראה שאת אותו שירות משלמים גם ${owners.a} וגם ${owners.b}: ` + dupSubs.map((d) => d.name).join(', ') + '. הרבה שירותים מציעים חבילה משפחתית או זוגית.',
        saving: Math.round(save), actions: ['בדקו חבילה משפחתית (Spotify Family, Apple One, YouTube Premium Family, Google One וכו\').', 'לביטוחים ותקשורת: איחוד לחשבון אחד מוריד לעיתים קרובות את המחיר לקו.'],
      });
    }

    // 3. Dining & delivery
    const dining = catSum('dining');
    if (dining > 0 && totalExp > 0) {
      const share = dining / totalExp;
      const delivery = exp.filter((t) => t.category === 'dining' && has(t, ['וולט', 'wolt', 'תן ביס', '10bis', 'משלוח']));
      if (share > 0.1 || perMonth(dining) > 1500) {
        ins.push({
          id: 'dining', level: share > 0.15 ? 'medium' : 'info', icon: '🍔',
          title: `מסעדות ומשלוחים: ${fmt(perMonth(dining))} בחודש (${Math.round(share * 100)}% מההוצאות)`,
          text: delivery.length ? `${Math.round(delivery.length / months)} הזמנות משלוח בחודש בממוצע, בסך ${fmt(perMonth(-sum(delivery.map((t) => t.amount))))} בחודש. משלוח עולה בדרך כלל פי 2-3 מבישול באותה ארוחה.` : 'חלק משמעותי מהתקציב הולך לאוכל בחוץ.',
          saving: Math.round(perMonth(dining) * 12 * 0.3),
          actions: ['קבעו תקציב חודשי למסעדות בלשונית "תקציב" ועקבו אחריו.', 'תכנון ארוחות שבועי ובישול בכמויות מקטינים את ההזמנות "כי אין מה לאכול".', 'אם יש לכם סיבוס/תן ביס מהעבודה, ודאו שאתם מנצלים את כל היתרה לפני שמשלמים מהכיס.'],
        });
      }
    }

    // 4. Telecom
    const tel = catSum('telecom');
    if (perMonth(tel) > 200) {
      ins.push({
        id: 'telecom', level: perMonth(tel) > 350 ? 'medium' : 'info', icon: '📱',
        title: `תקשורת (סלולר, אינטרנט, טלוויזיה): ${fmt(perMonth(tel))} בחודש`,
        text: 'בשוק התקשורת בישראל יש תחרות חזקה. מחירי קו סלולר וסיבים ירדו מאוד, ולקוחות ותיקים משלמים לרוב יותר מלקוחות חדשים.',
        saving: Math.round(Math.max(0, perMonth(tel) - 200) * 12 * 0.6),
        actions: ['השוו חבילות סלולר בחברות הזולות. חבילות בסיסיות עולות כיום עשרות שקלים לקו.', 'התקשרו למוקד השימור ובקשו את המחיר שמציעים ללקוח חדש.', 'בדקו אם אתם צריכים חבילת טלוויזיה, או שמספיקים לכם שירותי הסטרימינג.'],
      });
    }

    // 5. Insurance
    const insur = exp.filter((t) => t.category === 'insurance');
    if (insur.length) {
      const total = -sum(insur.map((t) => t.amount));
      const companies = new Set(insur.map((t) => merchantKey(t.desc).split(' ')[0]));
      ins.push({
        id: 'insurance', level: companies.size >= 3 ? 'medium' : 'info', icon: '🛡️',
        title: `ביטוחים: ${fmt(perMonth(total))} בחודש ב-${companies.size} גופים`,
        text: 'כפל ביטוחים (בריאות, תאונות אישיות, ביטוח חיים) נפוץ מאוד, במיוחד בין בני זוג וביחס לביטוח המשלים של קופת החולים.',
        saving: Math.round(perMonth(total) * 12 * 0.15),
        actions: ['היכנסו ל"הר הביטוח" של משרד האוצר וקבלו רשימה מלאה של הפוליסות של כל אחד מכם.', 'בקשו הצעות מחיר מתחרות לביטוח הרכב והדירה לפני החידוש השנתי.', 'שקלו פגישה עם יועץ ביטוח בלתי תלוי (לא סוכן) לבדיקת כפילויות.'],
      });
    }

    // 6. Category spikes (last month vs previous 3)
    const bm = byMonth(allTxs.filter((t) => !(catMeta[t.category] || {}).excluded && !(catMeta[t.category] || {}).income));
    const monthsSorted = [...bm.keys()].sort();
    if (monthsSorted.length >= 4) {
      const last = monthsSorted[monthsSorted.length - 1];
      const prev = monthsSorted.slice(-4, -1);
      const spikes = [];
      for (const c of Object.keys(catMeta)) {
        if (catMeta[c].excluded || catMeta[c].income) continue;
        const v = -sum((bm.get(last) || []).filter((t) => t.category === c).map((t) => t.amount));
        const base = sum(prev.map((m) => -sum((bm.get(m) || []).filter((t) => t.category === c).map((t) => t.amount)))) / prev.length;
        if (v - base > 300 && v > base * 1.3) spikes.push({ c, v, base });
      }
      if (spikes.length) {
        spikes.sort((a, b) => (b.v - b.base) - (a.v - a.base));
        ins.push({
          id: 'spikes', level: 'info', icon: '📊',
          title: `קפיצה בהוצאות בחודש ${last.split('-').reverse().join('/')}`,
          text: spikes.slice(0, 4).map((s) => `${catMeta[s.c].name}: ${fmt(s.v)} לעומת ממוצע ${fmt(s.base)}`).join(' · '),
          saving: null, actions: ['פתחו את לשונית "תנועות", סננו לפי הקטגוריה והחודש ובדקו מה גרם לקפיצה. ייתכן שזו הוצאה חד פעמית.'],
        });
      }
    }

    // 7. Cash
    const cash = catSum('cash');
    if (totalExp > 0 && cash / totalExp > 0.08) {
      ins.push({
        id: 'cash', level: 'info', icon: '💵',
        title: `${fmt(perMonth(cash))} בחודש נמשכים במזומן`, text: 'כסף מזומן קשה לעקוב אחריו. אי אפשר לדעת לאן הוא הלך.',
        saving: null, actions: ['שלמו בכרטיס או בביט כשאפשר, כדי שההוצאה תופיע בפירוט.', 'אם בכל זאת מושכים, רשמו בלשונית "תנועות" למה המזומן שימש.'],
      });
    }

    // 8. Savings rate
    if (totalInc > 0) {
      const net = totalInc - totalExp;
      const rate = net / totalInc;
      const saved = sum(txs.filter((t) => t.category === 'savings' && t.amount < 0).map((t) => -t.amount));
      if (rate < 0.1) {
        ins.push({
          id: 'rate', level: rate < 0 ? 'high' : 'medium', icon: '⚖️',
          title: rate < 0 ? `ההוצאות גבוהות מההכנסות ב-${fmt(perMonth(-net))} בחודש` : `שיעור החיסכון שלכם ${Math.round(rate * 100)}% בלבד`,
          text: 'כלל אצבע מקובל הוא לחסוך לפחות 10% עד 20% מההכנסה נטו, ולהחזיק כרית ביטחון של 3 עד 6 חודשי הוצאות.',
          saving: null, actions: ['הגדירו הוראת קבע לחיסכון ביום שאחרי המשכורת ("שלם לעצמך קודם").', 'השתמשו בלשונית "תקציב" כדי להגדיר תקרות לקטגוריות הגדולות.', 'התחילו מהתובנות שמסומנות "גבוה" ברשימה הזאת.'],
        });
      } else if (rate > 0.15 && saved < net * 0.3) {
        ins.push({
          id: 'idle', level: 'info', icon: '📈',
          title: `נשארים לכם כ-${fmt(perMonth(net))} בחודש. כדאי לוודא שהכסף לא נשאר בעו"ש`,
          text: 'כסף שנשאר בעו"ש לא צובר ריבית. בדרך כלל עדיף להעביר אותו לפיקדון, לקרן כספית או לחיסכון ארוך טווח (כמו קרן השתלמות), לפי מתי תצטרכו אותו.',
          saving: Math.round(perMonth(net) * 12 * 0.5 * 0.04),
          actions: ['הגדירו יעד חיסכון בלשונית "יעדים".', 'זה לא ייעוץ השקעות. לפני החלטה כדאי להתייעץ עם יועץ פנסיוני או יועץ השקעות מורשה.'],
        });
      }
    }

    // 9. Small purchases ("latte factor")
    const small = exp.filter((t) => t.amount < 0 && -t.amount < 40 && !['fees', 'subs'].includes(t.category));
    if (small.length / months > 40) {
      const total = -sum(small.map((t) => t.amount));
      ins.push({
        id: 'small', level: 'info', icon: '☕',
        title: `${Math.round(small.length / months)} קניות קטנות (מתחת ל-₪40) בחודש`,
        text: `ביחד ${fmt(perMonth(total))} בחודש, ${fmt(perMonth(total) * 12)} בשנה. אף קנייה כזאת לא מורגשת לבד, אבל ביחד הן מצטברות.`,
        saving: Math.round(perMonth(total) * 12 * 0.25), actions: ['נסו שבוע אחד בלי קניות קטנות ובדקו את ההבדל.'],
      });
    }

    // 10. Data quality
    const other = catSum('other');
    if (totalExp > 0 && other / totalExp > 0.2) {
      ins.push({
        id: 'other', level: 'info', icon: '🏷️',
        title: `${Math.round((other / totalExp) * 100)}% מההוצאות לא מסווגות`, text: 'ככל שיותר תנועות מסווגות, התובנות מדויקות יותר.',
        saving: null, actions: ['בלשונית "תנועות" סננו לפי "אחר" ושנו קטגוריה. המערכת תציע לזכור את בית העסק לפעם הבאה.'],
      });
    }
    const cardpay = txs.filter((t) => t.category === 'cardpay');
    const hasCardFiles = txs.some((t) => t.kind === 'card');
    if (cardpay.length && !hasCardFiles) {
      ins.push({
        id: 'cardfiles', level: 'info', icon: '💳',
        title: 'חסר פירוט כרטיסי אשראי',
        text: `בדפי הבנק יש ${fmt(-sum(cardpay.map((t) => t.amount)))} של חיובי כרטיסי אשראי, אבל בלי הפירוט אי אפשר לדעת על מה הכסף הוצא. החיובים האלה לא נספרים כהוצאה, כדי שלא יהיה כפל כשתייבאו את הפירוט.`,
        saving: null, actions: ['הורידו פירוט עסקאות לאקסל מאתר ישראכרט, כאל או מקס וייבאו אותו.'],
      });
    }

    const order = { high: 0, medium: 1, info: 2 };
    return ins.sort((a, b) => order[a.level] - order[b.level] || (b.saving || 0) - (a.saving || 0));
  }

  const api = { generate, detectRecurring, merchantKey };
  root.FFInsights = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
