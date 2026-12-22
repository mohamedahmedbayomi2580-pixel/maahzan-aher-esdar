// ينسخ البرنامج (building-store.html) إلى www/index.html ويضمن توافقه مع WebView القديم (أندرويد 7)
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'building-store.html');
const outDir = path.join(__dirname, '..', 'www');

if (!fs.existsSync(src)) {
  console.error('ERROR: building-store.html غير موجود في جذر المشروع');
  process.exit(1);
}

let html = fs.readFileSync(src, 'utf8');

// 1) إزالة ?? (غير مدعومة في WebView أقدم من Chrome 80)
html = html.replace(/String\(s\?\?''\)/g, "String(s==null?'':s)");

// 2) استبدال inset:0 (غير مدعومة في WebView أقدم من Chrome 87)
html = html.replace(/inset:0(?=[;"}])/g, 'top:0;right:0;bottom:0;left:0');

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
console.log('OK: www/index.html (' + Math.round(html.length / 1024) + ' KB)');
