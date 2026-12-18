/* Demo data generator: six months of a fictional couple's finances. */
(function (root) {
  'use strict';
  function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

  function generate() {
    const r = rng(42);
    const pick = (a) => a[Math.floor(r() * a.length)];
    const out = [];
    const now = new Date();
    const add = (y, m, d, desc, amount, owner, source, kind) => {
      const dd = Math.min(d, 28);
      out.push({ date: `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`, desc, amount: Math.round(amount * 100) / 100, owner, source, kind });
    };
    for (let back = 6; back >= 1; back--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - back, 1);
      const y = dt.getFullYear(), m = dt.getMonth() + 1;
      // Income
      add(y, m, 10, 'משכורת - חברת הייטק בע"מ', 17800 + Math.round(r() * 400), 'a', 'בנק הפועלים', 'bank');
      add(y, m, 9, 'משכורת משרד החינוך', 9400 + Math.round(r() * 200), 'b', 'בנק לאומי', 'bank');
      add(y, m, 20, 'ביטוח לאומי קצבת ילדים', 304, 'b', 'בנק לאומי', 'bank');
      // Fixed costs (bank)
      add(y, m, 1, 'משכנתא טפחות', -5200, 'joint', 'בנק הפועלים', 'bank');
      add(y, m, 5, 'ועד בית', -180, 'joint', 'בנק הפועלים', 'bank');
      add(y, m, 15, 'עיריית תל אביב ארנונה', -620, 'joint', 'בנק הפועלים', 'bank');
      if (m % 2 === 0) add(y, m, 18, 'חברת החשמל לישראל', -(420 + r() * 220), 'joint', 'בנק הפועלים', 'bank');
      if (m % 2 === 1) add(y, m, 19, 'תאגיד מים מי אביבים', -(160 + r() * 60), 'joint', 'בנק הפועלים', 'bank');
      add(y, m, 3, 'עמלת פעולה בערוץ ישיר', -6.9, 'a', 'בנק הפועלים', 'bank');
      add(y, m, 28, 'דמי ניהול חשבון', -14.5, 'a', 'בנק הפועלים', 'bank');
      add(y, m, 28, 'עמלת מינימום', -12, 'b', 'בנק לאומי', 'bank');
      if (back <= 3) add(y, m, 27, 'ריבית חובה', -(45 + r() * 40), 'a', 'בנק הפועלים', 'bank');
      add(y, m, 12, 'הפקדה לפיקדון', -1000, 'b', 'בנק לאומי', 'bank');
      add(y, m, 2, 'גן ילדים פרטי הדקל', -3100, 'joint', 'בנק לאומי', 'bank');
      add(y, m, 7, 'bit העברה לדני', -(100 + Math.round(r() * 300)), 'a', 'בנק הפועלים', 'bank');
      add(y, m, 22, 'משיכה מכספומט', -400, 'a', 'בנק הפועלים', 'bank');
      // Card charges appearing on bank statements (excluded, detail below)
      add(y, m, 10, 'ישראכרט חיוב חודשי', -6200 - r() * 800, 'a', 'בנק הפועלים', 'bank');
      add(y, m, 2, 'כאל חיוב לכרטיס', -4100 - r() * 600, 'b', 'בנק לאומי', 'bank');

      // Card detail - partner A (Isracard)
      const supers = ['שופרסל דיל', 'רמי לוי שיווק השקמה', 'יוחננוף', 'ויקטורי'];
      for (let i = 0; i < 6; i++) add(y, m, 2 + i * 4, pick(supers), -(180 + r() * 420), 'a', 'ישראכרט', 'card');
      for (let i = 0; i < 7; i++) add(y, m, 1 + i * 4, pick(['וולט', 'WOLT', 'תן ביס']), -(65 + r() * 110), 'a', 'ישראכרט', 'card');
      for (let i = 0; i < 3; i++) add(y, m, 4 + i * 9, pick(['פז אפליקציה', 'סונול', 'דור אלון']), -(250 + r() * 120), 'a', 'ישראכרט', 'card');
      add(y, m, 6, 'NETFLIX.COM', -59.9, 'a', 'ישראכרט', 'card');
      add(y, m, 8, 'SPOTIFY', -23.9, 'a', 'ישראכרט', 'card');
      add(y, m, 11, 'DISNEY PLUS', -39.9, 'a', 'ישראכרט', 'card');
      add(y, m, 13, 'הוט מובייל', -79, 'a', 'ישראכרט', 'card');
      add(y, m, 13, 'בזק בינלאומי סיבים', -129, 'a', 'ישראכרט', 'card');
      add(y, m, 14, 'הולמס פלייס', -329, 'a', 'ישראכרט', 'card');
      add(y, m, 16, 'הראל ביטוח רכב', -310, 'a', 'ישראכרט', 'card');
      add(y, m, 16, 'מגדל ביטוח חיים', -145, 'a', 'ישראכרט', 'card');
      add(y, m, 21, 'פנגו חניה', -(30 + r() * 40), 'a', 'ישראכרט', 'card');
      for (let i = 0; i < 18; i++) add(y, m, 1 + i, pick(['ארומה', 'קפה לנדוור', 'AM:PM', 'מאפיית אנג\'ל']), -(14 + r() * 24), 'a', 'ישראכרט', 'card');
      if (back === 2) add(y, m, 24, 'KSP מחשבים', -1890, 'a', 'ישראכרט', 'card');
      add(y, m, 18, 'דמי כרטיס', -15, 'a', 'ישראכרט', 'card');

      // Card detail - partner B (Cal)
      for (let i = 0; i < 5; i++) add(y, m, 3 + i * 5, pick(['שופרסל שלי', 'רמי לוי', 'סופר יודה']), -(140 + r() * 350), 'b', 'כאל', 'card');
      add(y, m, 8, 'SPOTIFY', -23.9, 'b', 'כאל', 'card');
      add(y, m, 9, 'APPLE.COM/BILL', -14.9, 'b', 'כאל', 'card');
      add(y, m, 9, 'YES פלוס', -199, 'b', 'כאל', 'card');
      add(y, m, 12, 'פרטנר תקשורת', -89, 'b', 'כאל', 'card');
      add(y, m, 15, 'הפניקס ביטוח בריאות', -186, 'b', 'כאל', 'card');
      add(y, m, 17, 'סופר-פארם', -(80 + r() * 180), 'b', 'כאל', 'card');
      for (let i = 0; i < 3; i++) add(y, m, 5 + i * 8, pick(['זארה', 'קסטרו', 'TERMINAL X', 'H&M']), -(120 + r() * 300), 'b', 'כאל', 'card');
      for (let i = 0; i < 4; i++) add(y, m, 2 + i * 7, pick(['מסעדת פרונטו', 'בורגר סאלון', 'סושי בר']), -(160 + r() * 200), 'b', 'כאל', 'card');
      add(y, m, 20, 'חוג שחייה ילדים', -260, 'b', 'כאל', 'card');
      if (back === 1) add(y, m, 23, 'BOOKING.COM מלון אילת', -2400, 'b', 'כאל', 'card');
    }
    return out;
  }
  root.FFDemo = { generate };
})(typeof window !== 'undefined' ? window : globalThis);
