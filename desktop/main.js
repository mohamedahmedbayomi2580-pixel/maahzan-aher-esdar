// مخزن اولاد شلبه — نسخة ويندوز (Electron 22 = آخر إصدار يدعم ويندوز 7)
// التخزين: قاعدة SQLite (sql.js) في ملف makhzan.db داخل مجلد بيانات المستخدم.
const { app, BrowserWindow, ipcMain, Menu, shell, dialog, session } = require('electron');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null, SQL = null, db = null, dbFile = null, dirty = false, timer = null;

function persist() {
  timer = null;
  if (!db || !dirty) return;
  dirty = false;
  try {
    const buf = Buffer.from(db.export());
    const tmp = dbFile + '.tmp';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, dbFile);
  } catch (e) {
    dirty = true;
    try { dialog.showErrorBox('تعذر حفظ البيانات', String((e && e.message) || e)); } catch (x) {}
  }
}
function markDirty() { dirty = true; if (!timer) timer = setTimeout(persist, 200); }

async function openDb() {
  const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
  SQL = await initSqlJs({ locateFile: () => wasmPath });
  dbFile = path.join(app.getPath('userData'), 'makhzan.db');
  let opened = null;
  const tryOpen = (f) => {
    if (!fs.existsSync(f)) return null;
    try { return new SQL.Database(new Uint8Array(fs.readFileSync(f))); } catch (e) { return null; }
  };
  opened = tryOpen(dbFile);
  if (!opened && fs.existsSync(dbFile)) {
    // الملف تالف: احتفظ به وجرّب آخر نسخة احتياطية
    try { fs.renameSync(dbFile, dbFile + '.corrupt-' + Date.now()); } catch (e) {}
    opened = tryOpen(dbFile + '.bak');
    if (opened) dialog.showErrorBox('تنبيه', 'ملف البيانات كان تالفاً، تم استرجاع آخر نسخة احتياطية تلقائية.');
  } else if (opened) {
    try { fs.copyFileSync(dbFile, dbFile + '.bak'); } catch (e) {}
  }
  db = opened || new SQL.Database();
  db.run('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY NOT NULL, v TEXT);');
  dirty = true; persist();
}

// نفس واجهة إضافة SQLite على أندرويد، فيعمل نفس كود البرنامج على الجهازين
ipcMain.handle('sql:cc', () => true);
ipcMain.handle('sql:open', () => true);
ipcMain.handle('sql:exec', (e, o) => { db.exec(o.statements); markDirty(); return { changes: { changes: 0 } }; });
ipcMain.handle('sql:query', (e, o) => {
  const st = db.prepare(o.statement);
  try {
    st.bind(o.values || []);
    const rows = [];
    while (st.step()) rows.push(st.getAsObject());
    return { values: rows };
  } finally { st.free(); }
});
ipcMain.handle('sql:set', (e, o) => {
  db.run('BEGIN');
  try {
    for (const s of o.set) db.run(s.statement, s.values || []);
    db.run('COMMIT');
  } catch (err) {
    try { db.run('ROLLBACK'); } catch (x) {}
    throw err;
  }
  markDirty();
  return { changes: { changes: o.set.length } };
});

function createWindow() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1100, height: 820, minWidth: 380, minHeight: 600,
    backgroundColor: '#050b18', autoHideMenuBar: true, title: 'مخزن اولاد شلبه',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });
  win.on('closed', () => { win = null; });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media'));
  try { await openDb(); } catch (e) {
    dialog.showErrorBox('تعذر فتح قاعدة البيانات', String((e && e.message) || e));
    app.quit(); return;
  }
  createWindow();
});
app.on('before-quit', persist);
app.on('will-quit', persist);
app.on('window-all-closed', () => { persist(); app.quit(); });
