// مخزن اولاد شلبه — نسخة ويندوز (Electron 22 = آخر إصدار يدعم ويندوز 7)
// التخزين: قاعدة SQLite (sql.js) في ملف makhzan.db داخل مجلد بيانات المستخدم.
const { app, BrowserWindow, ipcMain, Menu, shell, dialog, session, screen } = require('electron');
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
function markDirty() { dirty = true; if (!timer) timer = setTimeout(persist, 400); }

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

// مجلد الحفظ الذي يختاره المستخدم
const cfg = () => path.join(app.getPath('userData'), 'folder.txt');
const folder = () => { try { return fs.readFileSync(cfg(), 'utf8'); } catch (e) { return ''; } };
ipcMain.on('bk:folder', (e) => { e.returnValue = folder(); });
ipcMain.handle('bk:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return '';
  fs.writeFileSync(cfg(), r.filePaths[0]); return r.filePaths[0];
});
ipcMain.handle('bk:write', (e, name, data) => {
  try { const d = folder(); if (!d) return ''; const f = path.join(d, path.basename(name)); fs.writeFileSync(f, data); return f; } catch (err) { return ''; }
});
// تأكيد بدون تعليق خانات الكتابة
ipcMain.on('dlg:confirm', (e, m) => {
  e.returnValue = dialog.showMessageBoxSync(win, { type: 'question', message: m, buttons: ['موافق', 'إلغاء'], cancelId: 1, noLink: true }) === 0;
  win.focus(); win.webContents.focus();
});


// ===== تحديث البرنامج من ملف html (بدون إعادة بناء) =====
const appDir = () => path.join(app.getPath('userData'), 'app');
const customIndex = () => path.join(appDir(), 'index.html');
const builtinIndex = () => path.join(__dirname, 'app', 'index.html');

function validHtml(f) {
  try {
    const st = fs.statSync(f);
    if (!st.isFile() || st.size <= 20 * 1024) return false;
    const len = Math.min(4096, st.size);
    const buf = Buffer.alloc(len);
    const fd = fs.openSync(f, 'r');
    try { fs.readSync(fd, buf, 0, len, st.size - len); } finally { fs.closeSync(fd); }
    return buf.toString('utf8').toLowerCase().indexOf('</html>') !== -1;
  } catch (e) { return false; }
}
function currentInfo() {
  try {
    const f = customIndex();
    if (validHtml(f)) {
      const st = fs.statSync(f);
      return { custom: true, path: f, size: st.size, date: st.mtime.toLocaleString('ar-EG') };
    }
  } catch (e) {}
  let size = 0;
  try { size = fs.statSync(builtinIndex()).size; } catch (e) {}
  return { custom: false, path: builtinIndex(), size: size, date: '' };
}
function loadApp(w) {
  const info = currentInfo();
  return w.loadFile(info.custom ? info.path : builtinIndex());
}

ipcMain.handle('app:current', () => currentInfo());
ipcMain.handle('app:pick', async () => {
  try {
    const r = await dialog.showOpenDialog(win, {
      title: 'اختار ملف النسخة الجديدة',
      properties: ['openFile'],
      filters: [{ name: 'ملف برنامج', extensions: ['html', 'htm'] }]
    });
    if (r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, err: 'مفيش ملف اتختار' };
    const src = r.filePaths[0];
    if (!validHtml(src)) return { ok: false, err: 'الملف مش سليم — لازم يكون ملف html كامل وأكبر من 20 كيلو' };
    fs.mkdirSync(appDir(), { recursive: true });
    const dest = customIndex();
    if (fs.existsSync(dest)) { try { fs.copyFileSync(dest, path.join(appDir(), 'index.prev.html')); } catch (e) {} }
    try { fs.copyFileSync(src, dest); } catch (e) {
      return { ok: false, err: 'تعذر نسخ الملف — اقفل أي برنامج فاتح الملف وجرب تاني' };
    }
    if (!validHtml(dest)) { try { fs.unlinkSync(dest); } catch (e) {} return { ok: false, err: 'الملف اتلف أثناء النسخ — جرّب تاني' }; }
    const st = fs.statSync(dest);
    return { ok: true, size: st.size, date: st.mtime.toLocaleString('ar-EG') };
  } catch (e) { return { ok: false, err: 'حصلت مشكلة في اختيار الملف' }; }
});
ipcMain.handle('app:revert', () => {
  try {
    const dest = customIndex();
    if (fs.existsSync(dest)) {
      try { fs.renameSync(dest, path.join(appDir(), 'index.prev.html')); }
      catch (e) { try { fs.unlinkSync(dest); } catch (x) { return { ok: false, err: 'تعذر الرجوع للنسخة الأصلية' }; } }
    }
    return { ok: true };
  } catch (e) { return { ok: false, err: 'تعذر الرجوع للنسخة الأصلية' }; }
});
ipcMain.handle('app:reload', () => { try { if (win) win.reload(); return true; } catch (e) { return false; } });

function createWindow() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1100, height: 820, minWidth: 380, minHeight: 600,
    backgroundColor: '#050b18', autoHideMenuBar: true, title: 'مخزن اولاد شلبه',
    show: false, frame: true, maximizable: true, minimizable: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  // النافذة تغطي الشاشة كلها (وشريط المهام تحت يختفي) مع إن شريط العنوان فوق
  // فيه الإكس والتصغير والتكبير زي أي برنامج.
  win.once('ready-to-show', () => {
    try {
      const d = screen.getPrimaryDisplay();
      win.setBounds(d.bounds);
      win.setAlwaysOnTop(true, 'screen-saver');
    } catch (e) {}
    win.show();
    win.focus();
  });
  // F11 يبدّل بين التغطية الكاملة والوضع العادي
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F11') return;
    try {
      if (win.isAlwaysOnTop()) {
        win.setAlwaysOnTop(false);
        win.unmaximize();
        win.setSize(1100, 820);
        win.center();
      } else {
        const d = screen.getPrimaryDisplay();
        win.setBounds(d.bounds);
        win.setAlwaysOnTop(true, 'screen-saver');
      }
    } catch (err) {}
    e.preventDefault();
  });
  loadApp(win);
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (!isMain) return;
    const dest = customIndex();
    if (!fs.existsSync(dest)) return;
    try { fs.renameSync(dest, path.join(appDir(), 'index.bad-' + Date.now() + '.html')); } catch (x) { try { fs.unlinkSync(dest); } catch (y) {} }
    try { win.loadFile(builtinIndex()); } catch (x) {}
  });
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
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'media' || permission === 'notifications'));
  try { await openDb(); } catch (e) {
    dialog.showErrorBox('تعذر فتح قاعدة البيانات', String((e && e.message) || e));
    app.quit(); return;
  }
  createWindow();
});
app.on('before-quit', persist);
app.on('will-quit', persist);
app.on('window-all-closed', () => { persist(); app.quit(); });
