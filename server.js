'use strict';
const http = require('http');

const PORT = parseInt(process.env.PORT || '3000', 10);
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
const PC_AGENT_SECRET = process.env.PC_AGENT_SECRET || '';
const DASH_PASSWORD = process.env.DASH_PASSWORD || '';

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !PC_AGENT_SECRET) {
  console.error('Missing SUPABASE_URL, SUPABASE_ANON_KEY or PC_AGENT_SECRET env vars');
  process.exit(1);
}

const SB_HEADERS = {
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  'x-pc-secret': PC_AGENT_SECRET,
};

async function sb(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: {
      ...SB_HEADERS,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const err = new Error(`Supabase ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function checkAuth(req) {
  if (!DASH_PASSWORD) return true;
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  try {
    const decoded = Buffer.from(h.slice(6), 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    const pass = idx >= 0 ? decoded.slice(idx + 1) : decoded;
    return pass === DASH_PASSWORD;
  } catch { return false; }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1024 * 1024) { reject(new Error('body too large')); req.destroy(); }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>School PC Controllers</title>
<style>
  :root { --bg:#0b0f17; --panel:#121826; --panel2:#182032; --border:#243049; --text:#e6edf7; --muted:#8b98ad; --accent:#4f8cff; --green:#22c55e; --red:#ef4444; --amber:#f59e0b; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font-family: system-ui, "Segoe UI", Arial, sans-serif; height:100vh; display:flex; flex-direction:column; }
  header { display:flex; align-items:center; justify-content:space-between; padding:14px 22px; background:var(--panel); border-bottom:1px solid var(--border); }
  header h1 { font-size:18px; margin:0; letter-spacing:0.3px; }
  header .badge { font-size:12px; color:var(--muted); }
  main { flex:1; display:grid; grid-template-columns: 260px 1fr 380px; gap:14px; padding:14px; min-height:0; }
  .panel { background:var(--panel); border:1px solid var(--border); border-radius:12px; display:flex; flex-direction:column; min-height:0; overflow:hidden; }
  .panel h2 { font-size:12px; text-transform:uppercase; letter-spacing:1px; color:var(--muted); margin:0; padding:12px 14px; border-bottom:1px solid var(--border); }
  #pcs { overflow:auto; padding:8px; display:flex; flex-direction:column; gap:6px; }
  .pc { padding:10px 12px; border-radius:9px; cursor:pointer; border:1px solid transparent; background:var(--panel2); }
  .pc:hover { border-color:var(--border); }
  .pc.active { border-color:var(--accent); background:#16233d; }
  .pc .name { font-weight:600; font-size:14px; display:flex; align-items:center; gap:8px; }
  .dot { width:9px; height:9px; border-radius:50%; background:#4b5563; display:inline-block; flex:0 0 auto; }
  .dot.on { background:var(--green); box-shadow:0 0 8px var(--green); }
  .pc .meta { color:var(--muted); font-size:11px; margin-top:5px; line-height:1.5; }
  #screenWrap { flex:1; display:flex; flex-direction:column; min-height:0; }
  #screenBar { display:flex; align-items:center; justify-content:space-between; padding:10px 14px; border-bottom:1px solid var(--border); gap:10px; }
  #screenBar .title { font-weight:600; }
  #screenBar .sub { color:var(--muted); font-size:12px; }
  #screenBox { flex:1; background:#05070b; display:flex; align-items:center; justify-content:center; min-height:0; overflow:hidden; position:relative; }
  #screen { max-width:100%; max-height:100%; object-fit:contain; display:none; }
  #noScreen { color:var(--muted); font-size:14px; text-align:center; padding:20px; }
  .btn { background:var(--accent); color:white; border:none; border-radius:8px; padding:8px 13px; cursor:pointer; font-size:13px; font-weight:600; }
  .btn:hover { filter:brightness(1.1); }
  .btn.ghost { background:var(--panel2); border:1px solid var(--border); color:var(--text); font-weight:500; }
  .btn.danger { background:#7f1d1d; }
  .btn.small { padding:5px 9px; font-size:12px; }
  #cmdPanel { padding:12px 14px; border-top:1px solid var(--border); display:flex; flex-direction:column; gap:8px; }
  #cmdPanel .row { display:flex; gap:8px; }
  select, textarea, input { background:var(--panel2); border:1px solid var(--border); color:var(--text); border-radius:8px; padding:8px 10px; font-family:inherit; font-size:13px; outline:none; }
  textarea { width:100%; min-height:68px; resize:vertical; font-family:Consolas, monospace; }
  #quick { display:flex; flex-wrap:wrap; gap:6px; }
  #cmds { flex:1; overflow:auto; padding:8px; display:flex; flex-direction:column; gap:8px; }
  .cmd { background:var(--panel2); border:1px solid var(--border); border-radius:9px; padding:9px 10px; }
  .cmd .top { display:flex; justify-content:space-between; gap:8px; font-size:11px; color:var(--muted); }
  .cmd .code { font-family:Consolas, monospace; font-size:12px; margin:6px 0; white-space:pre-wrap; word-break:break-word; }
  .pill { font-size:10px; padding:2px 7px; border-radius:99px; font-weight:700; text-transform:uppercase; }
  .pill.pending { background:#3b2f0b; color:#fbbf24; }
  .pill.running { background:#0c2f5a; color:#60a5fa; }
  .pill.done { background:#0b3b22; color:#4ade80; }
  .pill.error { background:#4c1414; color:#f87171; }
  .cmd pre { margin:6px 0 0; background:#0b0f17; border:1px solid var(--border); border-radius:6px; padding:8px; font-size:11px; white-space:pre-wrap; word-break:break-word; max-height:160px; overflow:auto; color:#cbd5e1; }
  .cmd .actions { display:flex; justify-content:flex-end; margin-top:5px; }
  .link { color:var(--muted); cursor:pointer; font-size:11px; text-decoration:underline; background:none; border:none; padding:0; }
  @media (max-width: 1100px) { main { grid-template-columns: 1fr; grid-template-rows: auto 50vh 1fr; } }
</style>
</head>
<body>
<header>
  <h1>🖥️ School PC Controllers</h1>
  <div class="badge" id="clock">connecting…</div>
</header>
<main>
  <section class="panel">
    <h2>Computers</h2>
    <div id="pcs"><div class="meta" style="padding:10px;color:var(--muted)">Loading…</div></div>
  </section>
  <section class="panel">
    <div id="screenWrap">
      <div id="screenBar">
        <div>
          <div class="title" id="screenTitle">No PC selected</div>
          <div class="sub" id="screenSub"></div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn ghost small" id="refreshShot">Refresh</button>
          <button class="btn ghost small" id="fullScreen">Fullscreen</button>
        </div>
      </div>
      <div id="screenBox">
        <div id="noScreen">Select a computer to view its screen</div>
        <img id="screen" alt="screen">
      </div>
    </div>
    <div id="cmdPanel">
      <div class="row">
        <select id="targetPc" title="Target PC"></select>
        <select id="shell" title="Shell">
          <option value="powershell">PowerShell</option>
          <option value="cmd">CMD</option>
        </select>
      </div>
      <textarea id="command" placeholder="Type a command… e.g. hostname"></textarea>
      <div class="row" style="justify-content:space-between;align-items:center">
        <div id="quick">
          <button class="btn ghost small" data-cmd="hostname">hostname</button>
          <button class="btn ghost small" data-cmd="whoami">whoami</button>
          <button class="btn ghost small" data-cmd="ipconfig | Out-String">ipconfig</button>
          <button class="btn danger small" data-cmd="shutdown /r /t 0" data-confirm="Restart this PC?">Restart</button>
          <button class="btn danger small" data-cmd="shutdown /s /t 0" data-confirm="Shut down this PC?">Shutdown</button>
        </div>
        <button class="btn" id="send">Send ▶</button>
      </div>
    </div>
  </section>
  <section class="panel">
    <h2>Commands</h2>
    <div id="cmds"><div style="padding:10px;color:var(--muted);font-size:13px">Loading…</div></div>
  </section>
</main>
<script>
const $ = (s) => document.querySelector(s);
let selected = localStorage.getItem('selectedPc') || '';
let pcs = [];
let cmds = [];
let shotNonce = Date.now();
let lastShotAt = 0;

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function ago(iso) {
  if (!iso) return '';
  const d = new Date(iso).getTime();
  if (!d) return '';
  const s = Math.max(0, Math.round((Date.now() - d) / 1000));
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.round(s/60) + 'm ago';
  return Math.round(s/3600) + 'h ago';
}
function isOnline(p) { return p.last_seen && (Date.now() - new Date(p.last_seen).getTime()) < 25000; }

function renderPcs() {
  const box = $('#pcs');
  if (!pcs.length) { box.innerHTML = '<div style="padding:10px;color:var(--muted);font-size:13px">No PCs have checked in yet.</div>'; return; }
  if (!selected || !pcs.some(p => p.pc === selected)) selected = pcs[0].pc;
  box.innerHTML = pcs.map(p => \`
    <div class="pc \${p.pc === selected ? 'active' : ''}" data-pc="\${esc(p.pc)}">
      <div class="name"><span class="dot \${isOnline(p) ? 'on' : ''}"></span>\${esc(p.pc)}</div>
      <div class="meta">\${isOnline(p) ? 'Online' : 'Offline'} · \${esc(p.user_name || '')}<br>\${esc(p.ip || '')} · seen \${ago(p.last_seen)}</div>
    </div>\`).join('');
  box.querySelectorAll('.pc').forEach(el => el.addEventListener('click', () => {
    selected = el.dataset.pc; localStorage.setItem('selectedPc', selected); shotNonce = Date.now(); renderPcs(); renderScreen(); refreshShot(true);
  }));
  const sel = $('#targetPc');
  const cur = sel.value;
  sel.innerHTML = '<option value="all">All PCs</option>' + pcs.map(p => \`<option value="\${esc(p.pc)}">\${esc(p.pc)}</option>\`).join('');
  sel.value = (cur && (cur === 'all' || pcs.some(p => p.pc === cur))) ? cur : selected;
  if (selected) sel.value = selected;
}

function renderScreen() {
  const p = pcs.find(x => x.pc === selected);
  const img = $('#screen'), no = $('#noScreen');
  if (!p) { $('#screenTitle').textContent = 'No PC selected'; $('#screenSub').textContent = ''; img.style.display='none'; no.style.display='block'; no.textContent='Select a computer to view its screen'; return; }
  $('#screenTitle').textContent = p.pc;
  $('#screenSub').textContent = (isOnline(p) ? 'Online' : 'Offline') + ' · ' + (p.user_name || '') + ' ' + (p.ip || '');
  img.style.display = 'block';
  no.style.display = 'none';
}

function refreshShot(force) {
  if (!selected) return;
  const img = $('#screen');
  if (force || Date.now() - lastShotAt > 1800) {
    lastShotAt = Date.now();
    img.src = '/api/shot/' + encodeURIComponent(selected) + '?t=' + Date.now();
  }
}
$('#screen').addEventListener('error', () => { const img = $('#screen'); img.style.display='none'; const no = $('#noScreen'); no.style.display='block'; no.textContent='No screenshot yet for ' + selected; });
$('#screen').addEventListener('load', () => { const img = $('#screen'); img.style.display='block'; const no = $('#noScreen'); no.style.display='none'; });

function renderCmds() {
  const box = $('#cmds');
  const list = cmds.filter(c => c.pc === 'all' || c.pc === selected || !selected);
  if (!list.length) { box.innerHTML = '<div style="padding:10px;color:var(--muted);font-size:13px">No commands yet.</div>'; return; }
  box.innerHTML = list.map(c => \`
    <div class="cmd">
      <div class="top"><span>\${esc(c.pc)} · \${esc(c.shell)} · \${ago(c.created_at)}</span><span class="pill \${esc(c.status)}">\${esc(c.status)}</span></div>
      <div class="code">\${esc(c.command)}</div>
      \${c.output ? \`<pre>\${esc(c.output)}</pre>\` : ''}
      <div class="actions"><button class="link" data-del="\${c.id}">clear</button></div>
    </div>\`).join('');
  box.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    await fetch('/api/command?id=' + encodeURIComponent(b.dataset.del), { method: 'DELETE' });
    await tick();
  }));
}

async function tick() {
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    if (!r.ok) throw new Error('state ' + r.status);
    const d = await r.json();
    pcs = d.pcs || []; cmds = d.commands || [];
    $('#clock').textContent = new Date().toLocaleTimeString();
    renderPcs(); renderScreen(); renderCmds(); refreshShot(false);
  } catch (e) { $('#clock').textContent = 'error: ' + e.message; }
}

async function sendCmd(text, shell, pc) {
  const command = (text ?? $('#command').value).trim();
  if (!command) return;
  const target = pc || $('#targetPc').value || selected || 'all';
  const sh = shell || $('#shell').value || 'powershell';
  const r = await fetch('/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pc: target, command, shell: sh }) });
  if (!r.ok) { alert('Failed: ' + await r.text()); return; }
  $('#command').value = '';
  await tick();
}

$('#send').addEventListener('click', () => sendCmd());
$('#command').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendCmd(); });
document.querySelectorAll('#quick [data-cmd]').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.confirm && !confirm(b.dataset.confirm)) return;
  sendCmd(b.dataset.cmd, b.dataset.cmd.startsWith('shutdown') ? 'cmd' : 'powershell', selected);
}));
$('#refreshShot').addEventListener('click', () => refreshShot(true));
$('#fullScreen').addEventListener('click', () => { const el = $('#screenBox'); if (el.requestFullscreen) el.requestFullscreen(); });
$('#targetPc').addEventListener('change', () => { const v = $('#targetPc').value; if (v !== 'all') { selected = v; localStorage.setItem('selectedPc', selected); renderPcs(); renderScreen(); refreshShot(true); } });

tick();
setInterval(tick, 2500);
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const path = url.pathname;

    if (!checkAuth(req)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="School PC Controllers"' });
      res.end('Authentication required');
      return;
    }

    if (req.method === 'GET' && path === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(HTML);
      return;
    }

    if (req.method === 'GET' && path === '/api/state') {
      const [pcs, commands] = await Promise.all([
        sb('/rest/v1/pc_status?select=pc,hostname,last_seen,user_name,ip&order=last_seen.desc'),
        sb('/rest/v1/pc_commands?select=id,created_at,pc,command,shell,status,output,completed_at&order=id.desc&limit=30'),
      ]);
      sendJson(res, 200, { pcs: pcs || [], commands: commands || [], now: Date.now() });
      return;
    }

    if (req.method === 'POST' && path === '/api/command') {
      const raw = await readBody(req);
      const body = JSON.parse(raw || '{}');
      const command = String(body.command || '').trim();
      if (!command) { sendJson(res, 400, { error: 'command required' }); return; }
      const pc = String(body.pc || 'all').trim() || 'all';
      const shell = body.shell === 'cmd' ? 'cmd' : 'powershell';
      const created = await sb('/rest/v1/pc_commands', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ pc, command, shell, status: 'pending' }),
      });
      sendJson(res, 200, { ok: true, row: Array.isArray(created) ? created[0] : created });
      return;
    }

    if (req.method === 'DELETE' && path === '/api/command') {
      const id = String(url.searchParams.get('id') || '');
      if (!/^\d+$/.test(id)) { sendJson(res, 400, { error: 'bad id' }); return; }
      await sb(`/rest/v1/pc_commands?id=eq.${id}`, { method: 'DELETE' });
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && path.startsWith('/api/shot/')) {
      const pc = decodeURIComponent(path.slice('/api/shot/'.length));
      if (!/^[A-Za-z0-9._-]+$/.test(pc)) { sendJson(res, 400, { error: 'bad pc' }); return; }
      const imgRes = await fetch(`${SUPABASE_URL}/storage/v1/object/public/screenshots/${encodeURIComponent(pc)}.jpg?t=${Date.now()}`, { cache: 'no-store' });
      if (!imgRes.ok) { sendJson(res, 404, { error: 'no screenshot' }); return; }
      const buf = Buffer.from(await imgRes.arrayBuffer());
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store, max-age=0', 'Content-Length': buf.length });
      res.end(buf);
      return;
    }

    sendJson(res, 404, { error: 'not found' });
  } catch (e) {
    console.error('request error:', e);
    if (!res.headersSent) sendJson(res, 500, { error: e.message });
    else res.end();
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`School PC Controllers dashboard listening on port ${PORT}`);
});
