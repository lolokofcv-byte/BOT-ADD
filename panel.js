const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const PORT = Number(process.env.PORT) || 3000;
const PASSWORD = process.env.PANEL_PASSWORD || "";
const DATA_DIR = path.join(__dirname, "data");
const ADMINS_FILE = path.join(DATA_DIR, "admins.json");

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(ADMINS_FILE)) fs.writeFileSync(ADMINS_FILE, "[]\n", "utf8");

// تخزين عمليات الحسابات الخمسة الشغالة حالياً
const workers = {}; // { 1: ChildProcess, ... }
const sessions = new Set();

function parseBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); } catch { resolve({}); }
    });
  });
}

function getCookies(req) {
  const raw = req.headers.cookie || "";
  const map = {};
  raw.split(";").forEach((p) => {
    const [k, ...v] = p.trim().split("=");
    if (k) map[k] = decodeURIComponent(v.join("="));
  });
  return map;
}

function isAuthed(req) {
  const c = getCookies(req);
  return c.panel_token && sessions.has(c.panel_token);
}

function appstatePath(slot) {
  return path.join(__dirname, `appstate-${slot}.json`);
}

function getStatus() {
  let admins = [];
  try { admins = JSON.parse(fs.readFileSync(ADMINS_FILE, "utf8")); } catch {}
  const slots = [];
  for (let i = 1; i <= 5; i++) {
    const p = appstatePath(i);
    let cookieText = "";
    if (fs.existsSync(p)) {
      try { cookieText = fs.readFileSync(p, "utf8"); } catch {}
    }
    slots.push({
      slot: i,
      running: Boolean(workers[i] && !workers[i].killed),
      cookie: cookieText
    });
  }
  return { admins: Array.isArray(admins) ? admins : [], slots };
}

function startSlot(slot) {
  stopSlot(slot);
  const p = appstatePath(slot);
  if (!fs.existsSync(p)) return { ok: false, error: "احفظ الكوكيز أولاً" };

  // نشغّل worker.js مع تمرير مسار الكوكيز الخاص بهذه الخانة
  const child = spawn(process.execPath, [path.join(__dirname, "worker.js"), p], {
    stdio: "inherit",
    env: { ...process.env, APPSTATE_FILE: p, SLOT_ID: String(slot) }
  });

  workers[slot] = child;
  child.on("exit", () => {
    if (workers[slot] === child) delete workers[slot];
  });
  return { ok: true };
}

function stopSlot(slot) {
  if (workers[slot]) {
    try { workers[slot].kill("SIGTERM"); } catch {}
    delete workers[slot];
  }
}

const LOGIN_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>دخول لوحة البوت</title>
<style>
  body { margin:0; height:100vh; display:flex; align-items:center; justify-content:center; background:#0d1117; color:#fff; font-family:system-ui,sans-serif; }
  .box { background:#000; border:1px solid #30363d; padding:28px; border-radius:12px; width:90%; max-width:340px; text-align:center; box-shadow:0 10px 30px rgba(0,0,0,.6); }
  h2 { margin:0 0 18px; font-size:20px; }
  input { width:100%; box-sizing:border-box; padding:12px; background:#111; color:#fff; border:1px solid #444; border-radius:8px; font-size:15px; outline:none; margin-bottom:14px; text-align:center; }
  input:focus { border-color:#238636; }
  button { width:100%; padding:12px; background:#238636; color:#fff; border:none; border-radius:8px; font-size:16px; font-weight:bold; cursor:pointer; }
  button:hover { background:#2ea043; }
  .err { color:#f85149; margin-top:10px; font-size:14px; }
</style>
</head>
<body>
  <div class="box">
    <h2>أدخل كلمة السر</h2>
    <input id="pw" type="password" placeholder="كلمة السر" />
    <button onclick="login()">دخول</button>
    <div id="err" class="err"></div>
  </div>
<script>
async function login() {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: document.getElementById('pw').value })
  });
  if (res.ok) location.reload();
  else document.getElementById('err').textContent = 'كلمة السر غير صحيحة';
}
document.getElementById('pw').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
</script>
</body>
</html>`;

const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>لوحة تحكم BOT-ADD</title>
<style>
  body { margin:0; padding:16px; background:#0d1117; color:#e6edf3; font-family:system-ui,sans-serif; }
  .card { background:#161b22; border:1px solid #30363d; border-radius:10px; padding:16px; margin-bottom:16px; }
  h1 { font-size:20px; margin:0 0 14px; }
  h3 { font-size:16px; margin:0 0 10px; display:flex; align-items:center; justify-content:space-between; }
  textarea, input[type=text] { width:100%; box-sizing:border-box; background:#0d1117; color:#fff; border:1px solid #30363d; border-radius:8px; padding:10px; font-family:monospace; font-size:13px; }
  textarea { min-height:110px; resize:vertical; }
  .row { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px; align-items:center; }
  button { padding:8px 14px; border:none; border-radius:6px; color:#fff; font-weight:bold; cursor:pointer; font-size:13px; }
  .btn-green { background:#238636; }
  .btn-red { background:#da3633; }
  .btn-blue { background:#1f6feb; }
  .badge { padding:3px 8px; border-radius:12px; font-size:12px; }
  .on { background:#1b4721; color:#3fb950; }
  .off { background:#3c1f1e; color:#f85149; }
</style>
</head>
<body>
  <h1>لوحة تحكم BOT-ADD (5 حسابات)</h1>

  <div class="card">
    <h3>إدارة الأدمن (IDs مفصولة بفاصلة أو سطر جديد)</h3>
    <textarea id="adminsBox" placeholder="مثال:\n61597174022438"></textarea>
    <div style="margin-top:8px;">
      <button class="btn-blue" onclick="saveAdmins()">حفظ الأدمن</button>
      <span id="adminMsg" style="margin-right:10px;font-size:13px;color:#3fb950;"></span>
    </div>
  </div>

  <div id="slotsContainer"></div>

<script>
async function load() {
  const res = await fetch('/api/status');
  const data = await res.json();
  document.getElementById('adminsBox').value = (data.admins || []).join('\\n');

  const c = document.getElementById('slotsContainer');
  c.innerHTML = '';
  data.slots.forEach(s => {
    const div = document.createElement('div');
    div.className = 'card';
    div.innerHTML = \`
      <h3>
        <span>حساب كوكيز رقم \${s.slot}</span>
        <span class="badge \${s.running ? 'on' : 'off'}">\${s.running ? 'يعمل الآن' : 'متوقف'}</span>
      </h3>
      <div class="row">
        <button class="btn-green" onclick="saveAndStart(\${s.slot})">حفظ وتشغيل</button>
        <button class="btn-blue" onclick="saveCookie(\${s.slot})">حفظ فقط</button>
        <button class="btn-red" onclick="stopSlot(\${s.slot})">إيقاف</button>
        <span id="msg-\${s.slot}" style="font-size:13px;"></span>
      </div>
      <textarea id="cookie-\${s.slot}" placeholder="الصق كوكيز JSON هنا..."></textarea>
    \`;
    c.appendChild(div);
    document.getElementById(\`cookie-\${s.slot}\`).value = s.cookie || '';
  });
}

async function saveAdmins() {
  const raw = document.getElementById('adminsBox').value;
  const list = raw.split(/[\\s,]+/).map(x => x.trim()).filter(Boolean);
  const res = await fetch('/api/admins', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ admins: list })
  });
  const j = await res.json();
  document.getElementById('adminMsg').textContent = j.ok ? 'تم حفظ الأدمن ✓ (' + j.count + ')' : 'خطأ في الحفظ';
}

async function saveCookie(slot) {
  const cookie = document.getElementById('cookie-' + slot).value;
  const msg = document.getElementById('msg-' + slot);
  const res = await fetch('/api/slot/' + slot + '/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cookie })
  });
  const j = await res.json();
  msg.style.color = j.ok ? '#3fb950' : '#f85149';
  msg.textContent = j.ok ? 'تم الحفظ ✓' : (j.error || 'خطأ في JSON');
  return j.ok;
}

async function saveAndStart(slot) {
  const ok = await saveCookie(slot);
  if (!ok) return;
  const msg = document.getElementById('msg-' + slot);
  const res = await fetch('/api/slot/' + slot + '/start', { method: 'POST' });
  const j = await res.json();
  msg.style.color = j.ok ? '#3fb950' : '#f85149';
  msg.textContent = j.ok ? 'تم التشغيل ✓' : (j.error || 'فشل التشغيل');
  load();
}

async function stopSlot(slot) {
  await fetch('/api/slot/' + slot + '/stop', { method: 'POST' });
  load();
}

load();
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];

  if (url === "/api/login" && req.method === "POST") {
    const body = await parseBody(req);
    if (body.password === PASSWORD) {
      const token = Math.random().toString(36).slice(2) + Date.now();
      sessions.add(token);
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Set-Cookie": `panel_token=${token}; HttpOnly; Path=/`
      });
      res.end(JSON.stringify({ ok: true }));
    } else {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false }));
    }
    return;
  }

  if (url === "/" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(isAuthed(req) ? DASHBOARD_HTML : LOGIN_HTML);
    return;
  }

  if (!isAuthed(req)) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "unauthorized" }));
    return;
  }

  if (url === "/api/status" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(getStatus()));
    return;
  }

  if (url === "/api/admins" && req.method === "POST") {
    const body = await parseBody(req);
    const arr = Array.isArray(body.admins) ? body.admins.map(String).filter(Boolean) : [];
    fs.writeFileSync(ADMINS_FILE, JSON.stringify([...new Set(arr)], null, 2) + "\n", "utf8");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, count: arr.length }));
    return;
  }

  const m = url.match(/^\/api\/slot\/([1-5])\/(save|start|stop)$/);
  if (m && req.method === "POST") {
    const slot = Number(m[1]);
    const action = m[2];
    if (action === "save") {
      const body = await parseBody(req);
      try {
        const parsed = JSON.parse(body.cookie || "");
        if (!Array.isArray(parsed)) throw new Error("الكوكيز يجب أن تكون مصفوفة JSON []");
        fs.writeFileSync(appstatePath(slot), JSON.stringify(parsed, null, 2), "utf8");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
      return;
    }
    if (action === "start") {
      const out = startSlot(slot);
      res.writeHead(out.ok ? 200 : 400, { "Content-Type": "application/json" });
      res.end(JSON.stringify(out));
      return;
    }
    if (action === "stop") {
      stopSlot(slot);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
  }

  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`\n✅ لوحة التحكم شغالة الآن على: http://localhost:${PORT}`);
});
