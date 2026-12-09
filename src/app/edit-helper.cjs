const fs = require('fs');
module.exports = function edit(f, pairs) {
  let t = fs.readFileSync(f, 'utf8');
  const crlf = t.includes('\r\n');
  for (let [a, b] of pairs) {
    if (crlf) { a = a.replace(/\r?\n/g, '\r\n'); b = b.replace(/\r?\n/g, '\r\n'); }
    if (t.split(a).length !== 2) throw new Error(f + ': not unique/missing: ' + a.slice(0, 60));
    t = t.replace(a, () => b);
  }
  fs.writeFileSync(f, t);
};
