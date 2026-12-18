/* Auto-categorisation by merchant keywords (Hebrew + English). */
(function (root) {
  'use strict';

  // Categories. `excluded`: not counted as expense/income (avoids double counting).
  const CATEGORIES = [
    { id: 'food', name: 'סופר ומזון', icon: '🛒', color: '#2a9d8f' },
    { id: 'dining', name: 'מסעדות ומשלוחים', icon: '🍔', color: '#e76f51' },
    { id: 'transport', name: 'רכב ותחבורה', icon: '🚗', color: '#457b9d' },
    { id: 'bills', name: 'חשבונות הבית', icon: '💡', color: '#f4a261' },
    { id: 'telecom', name: 'תקשורת וסלולר', icon: '📱', color: '#8d6cab' },
    { id: 'insurance', name: 'ביטוחים', icon: '🛡️', color: '#6c757d' },
    { id: 'health', name: 'בריאות ופארם', icon: '💊', color: '#e9c46a' },
    { id: 'subs', name: 'מנויים דיגיטליים', icon: '📺', color: '#c1121f' },
    { id: 'shopping', name: 'קניות וביגוד', icon: '🛍️', color: '#bc6c25' },
    { id: 'kids', name: 'ילדים וחינוך', icon: '🎒', color: '#0096c7' },
    { id: 'leisure', name: 'פנאי, חופשות ובילוי', icon: '✈️', color: '#52b788' },
    { id: 'sport', name: 'ספורט', icon: '🏋️', color: '#40916c' },
    { id: 'housing', name: 'דיור, משכנתא והלוואות', icon: '🏠', color: '#7f5539' },
    { id: 'fees', name: 'עמלות וריביות', icon: '🏦', color: '#9d0208' },
    { id: 'cash', name: 'משיכות מזומן', icon: '💵', color: '#6a994e' },
    { id: 'transfers', name: 'העברות וביט', icon: '🔁', color: '#adb5bd' },
    { id: 'other', name: 'אחר', icon: '📦', color: '#999999' },
    { id: 'income', name: 'הכנסות', icon: '💰', color: '#2d6a4f', income: true },
    { id: 'savings', name: 'חיסכון והשקעות', icon: '📈', color: '#1d3557', excluded: true },
    { id: 'cardpay', name: 'חיוב כרטיס אשראי (כפילות)', icon: '💳', color: '#ced4da', excluded: true },
    { id: 'internal', name: 'העברה בין החשבונות שלנו', icon: '↔️', color: '#dee2e6', excluded: true },
  ];

  const K = {
    cardpay: ['ישראכרט', ' כאל', 'ויזה כאל', 'כרטיסי אשראי', 'מקס איט', 'max it', 'לאומי קארד', 'לאומיקארד', 'אמריקן אקספרס', 'אמקס', 'דיינרס', 'diners', 'חיוב כרטיס', 'כרטיס דביט', 'cal-', 'isracard'],
    fees: ['עמלה', 'עמלת', 'עמלות', 'דמי ניהול', 'דמי כרטיס', 'ריבית חובה', 'ריבית על', 'דמי טיפול', 'עמ.', 'ריבית פיגורים'],
    cash: ['משיכת מזומן', 'משיכה מכספומט', 'כספומט', 'מזומן', 'atm', 'משיכה'],
    savings: ['פיקדון', 'פקדון', 'חיסכון', 'חסכון', 'קופת גמל', 'קרן השתלמות', 'השתלמות', 'ני"ע', 'ניע', 'ניירות ערך', 'קרן כספית', 'קניית מט"ח', 'אינטראקטיב', 'interactive brokers', 'אקסלנס', 'מיטב טרייד'],
    housing: ['משכנתא', 'משכנתה', 'הלוואה', 'הלואה', 'החזר הלוואה', 'שכר דירה', 'שכ"ד', 'שכד', 'טפחות משכ'],
    transfers: ['bit', 'ביט', 'paybox', 'פייבוקס', 'pepper pay', 'העברה', 'העב.', 'זיכוי מ', 'הפקדה'],
    food: ['שופרסל', 'רמי לוי', 'יוחננוף', 'ויקטורי', 'מגה ב', 'אושר עד', 'טיב טעם', 'יינות ביתן', 'חצי חינם', 'קרפור', 'carrefour', 'am:pm', 'ampm', 'סופר', 'מכולת', 'פרש מרקט', 'קשת טעמים', 'שוק', 'מעדני', 'יש חסד', 'סטופ מרקט', 'זול ובגדול', 'מחסני השוק', 'נתיב החסד', 'קואופ', 'פירות', 'ירקות', 'מאפי', 'מאפה', 'קצביה', 'אטליז', 'good pharm market'],
    dining: ['וולט', 'wolt', 'תן ביס', '10bis', 'סיבוס', 'cibus', 'מסעד', 'קפה', 'cafe', 'coffee', 'ארומה', 'מקדונלד', 'mcdonald', 'בורגר', 'burger', 'פיצה', 'pizza', 'דומינו', 'גרג', 'לנדוור', 'רולדין', 'שווארמה', 'פלאפל', 'סושי', 'sushi', ' בר ', 'פאב', 'קונדיטור', 'גלידה', 'אגאדיר', 'מוזס', 'japanika', 'ג׳פניקה', 'בנדיקט', 'kfc'],
    transport: [' פז ', ' פז-', 'פז אפליקציה', 'yellow', ' דלק', 'סונול', 'דור אלון', ' ten ', ' טן ', 'תחנת', 'רב קו', 'רב-קו', 'רבקו', 'מוביט', 'moovit', 'gett', 'גט טקסי', 'יאנגו', 'yango', 'פנגו', 'pango', 'סלופארק', 'cellopark', 'חניון', 'חניה', 'אחוזת החוף', 'כביש 6', 'כביש חוצה', 'נתיבי', 'רכבת', 'אגד', ' דן ', 'מוסך', 'טסט', 'רישוי', 'צמיגים', 'ליסינג', 'שלמה סיקסט', 'אוטו', 'אילון', 'wash', 'שטיפ'],
    bills: ['חברת החשמל', 'חח"י', 'חברת חשמל', 'מקורות', 'תאגיד מים', 'תאגיד המים', ' מי ', ' מים ', 'ארנונה', 'עירית', 'עיריית', 'מועצה', 'ועד בית', 'וועד בית', 'סופרגז', 'אמישראגז', 'פזגז', ' גז ', 'elec', 'electric'],
    telecom: ['בזק', 'bezeq', ' הוט ', ' hot ', ' hot-', ' yes ', ' יס ', 'פרטנר', 'partner', 'סלקום', 'cellcom', 'פלאפון', 'pelephone', 'גולן טלקום', 'golan', '019', '012', 'xfone', 'אקספון', 'רמי לוי תקשורת', 'וויקום', 'we4g', 'סטינג', 'sting', 'הוט מובייל', 'triple c', 'אינטרנט'],
    insurance: ['ביטוח', 'הראל', 'מגדל', 'הפניקס', 'מנורה', 'איילון', 'aig', 'ליברה', 'ישיר', '9 מיליון', 'שומרה', 'הכשרה', 'כלל ביט', 'כלל חב', 'ביטוח ישיר', 'wesure', 'וישור'],
    health: ['סופר-פארם', 'סופר פארם', 'superpharm', 'super-pharm', ' be ', 'גוד פארם', 'מכבי', 'כללית', 'מאוחדת', 'לאומית', 'בית מרקחת', 'פארם', 'רופא', 'שיניים', 'אופטיק', 'מרפאה', 'קליניק', 'רפואי', 'תרופ', 'dent'],
    subs: ['netflix', 'נטפליקס', 'spotify', 'ספוטיפיי', 'apple.com', 'itunes', 'icloud', 'google', 'youtube', 'disney', 'דיסני', 'amazon prime', 'prime video', 'microsoft', 'adobe', 'chatgpt', 'openai', 'anthropic', 'claude.ai', 'dropbox', 'canva', 'audible', 'storytel', 'סטוריטל', 'patreon', 'playstation', 'xbox', 'nintendo', 'steam', 'linkedin', 'zoom', 'notion', 'github'],
    shopping: ['זארה', 'zara', 'h&m', 'קסטרו', 'castro', 'פוקס', 'fox', 'terminal x', 'טרמינל', 'אמזון', 'amazon', 'aliexpress', 'עלי אקספרס', 'shein', 'שיין', 'איקאה', 'ikea', 'אייס', 'ace ', 'הום סנטר', 'ksp', 'באג', 'bug', 'מחסני חשמל', 'גולף', 'רנואר', 'אמריקן איגל', 'נעלי', 'מגה ספורט', 'דקאתלון', 'decathlon', 'next', 'asos', 'ebay', 'temu', 'טמו', 'ivory', 'איבורי', 'למשרד', 'קרביץ', 'ממתק', 'תכשיט', 'שקם אלקטריק', 'שקם'],
    kids: [' גן ', 'גנון', 'צהרון', 'בית ספר', 'בי"ס', 'חוג', 'מעון', 'אוניברסיט', 'מכללה', 'צעצוע', 'toys', 'שילב', 'מוצצים', 'קורס', 'שיעור', 'סטימצקי', 'צומת ספרים', 'קייטנה', 'תנועת נוער'],
    leisure: ['סינמה', 'cinema', 'יס פלאנט', 'כרטיס', 'eventim', 'לאן', 'leaan', 'מלון', 'hotel', 'booking', 'airbnb', 'אל על', 'el al', 'elal', 'ישראייר', 'ארקיע', 'wizz', 'ryanair', 'easyjet', 'טיסה', 'טיסות', 'expedia', 'agoda', 'מוזיאון', 'פארק', 'לונה', 'זאפה', 'בארבי', 'הופעה', 'גולף', 'קאנטרי'],
    sport: ['הולמס', 'holmes', 'gym', 'כושר', 'יוגה', 'yoga', 'פילאטיס', 'pilates', 'קרוספיט', 'crossfit', 'גו אקטיב', 'go active', 'בריכה', 'ספורט'],
    income: ['משכורת', 'שכר', 'מעסיק', 'ביטוח לאומי', 'קצבה', 'קצבת', 'החזר מס', 'מס הכנסה החזר', 'ריבית זכות', 'דיבידנד', 'מענק', 'בונוס'],
  };

  // Order of evaluation for expenses (first match wins)
  const EXP_ORDER = ['cardpay', 'fees', 'savings', 'housing', 'subs', 'telecom', 'insurance', 'health', 'bills', 'dining', 'food', 'transport', 'kids', 'sport', 'leisure', 'shopping', 'cash', 'transfers'];

  function normKey(desc) {
    return String(desc || '').toLowerCase().replace(/[\u200e\u200f]/g, '')
      .replace(/\d{4,}/g, '').replace(/[*#]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function has(text, kw) { return text.includes(kw); }

  /** rules: [{match:'text', cat:'id'}] user rules (priority). */
  function categorize(tx, rules) {
    const text = ' ' + normKey(tx.desc + ' ' + (tx.details || '')) + ' ';
    if (rules && rules.length) {
      for (const r of rules) if (r.match && text.includes(r.match.toLowerCase())) return r.cat;
    }
    if (tx.amount > 0 && tx.kind !== 'card') {
      if (K.savings.some((k) => has(text, k))) return 'savings';
      if (K.income.some((k) => has(text, k))) return 'income';
      if (K.transfers.some((k) => has(text, k))) return 'transfers';
      return 'income';
    }
    // Expenses (and card refunds, which keep the merchant's category and offset it).
    // Card-company charges only make sense on a bank statement.
    for (const id of EXP_ORDER) {
      if (id === 'cardpay' && tx.kind === 'card') continue;
      if (K[id].some((k) => has(text, k))) return id;
    }
    return 'other';
  }

  const api = { CATEGORIES, categorize, normKey, KEYWORDS: K };
  root.FFCat = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
