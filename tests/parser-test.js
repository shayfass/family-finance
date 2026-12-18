global.XLSX = require('../lib/xlsx.full.min.js');
const P = require('../js/parser.js');
const C = require('../js/categorize.js');
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '../samples');
for (const f of fs.readdirSync(dir)) {
  const sheets = P.parseWorkbook(new Uint8Array(fs.readFileSync(path.join(dir, f))), f);
  if (!sheets.length) { console.log('!!', f, 'NOT RECOGNIZED'); continue; }
  for (const an of sheets) {
    const rows = P.extract(an, {});
    console.log(`== ${f} kind=${an.kind} src=${an.source} cols=${JSON.stringify(an.cols)}`);
    rows.forEach(r => console.log('  ', r.date, r.amount, r.desc, '→', C.categorize({...r, kind: an.kind})));
  }
}
