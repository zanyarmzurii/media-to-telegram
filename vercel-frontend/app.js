// Navnîşana servera herêmî (la laptopê) — divê start-server.bat bixebite
const API_BASE = 'http://localhost:3000';

const form = document.getElementById('form');
const urlInput = document.getElementById('url');
const tokenInput = document.getElementById('token');
const chatInput = document.getElementById('chat');
const sendBtn = document.getElementById('sendBtn');
const cfgNote = document.getElementById('cfgNote');
const authField = document.getElementById('authField');
const authkeyInput = document.getElementById('authkey');
const statusBox = document.getElementById('status');
const statusMsg = document.getElementById('statusMsg');
const counter = document.getElementById('counter');
const barFill = document.getElementById('barFill');
const resultsEl = document.getElementById('results');
const appEl = document.getElementById('app');
const loginEl = document.getElementById('login');
const loginForm = document.getElementById('loginForm');
const loginUser = document.getElementById('loginUser');
const loginPass = document.getElementById('loginPass');
const loginErr = document.getElementById('loginErr');

const KIND_LABEL = { image: 'وێنە', video: 'ڤیدیۆ', audio: 'دەنگ' };
const KIND_ICON = { image: '🖼️', video: '🎬', audio: '🎵' };

let pollTimer = null;
let authEnabled = false;
let loginEnabled = false;
let sessionToken = localStorage.getItem('mt_session') || '';

// restore override
try {
  const t = localStorage.getItem('mt_token');
  const c = localStorage.getItem('mt_chat');
  const a = localStorage.getItem('mt_auth');
  if (t) tokenInput.value = t;
  if (c) chatInput.value = c;
  if (a) authkeyInput.value = a;
} catch {}

function showLogin() {
  loginEl.hidden = false;
  appEl.hidden = true;
}
function showApp() {
  loginEl.hidden = true;
  appEl.hidden = false;
}

function warn(msg) {
  cfgNote.hidden = false;
  cfgNote.textContent = msg;
  cfgNote.classList.add('warn');
}

async function loadConfig() {
  try {
    const r = await fetch(API_BASE + '/api/config');
    const cfg = await r.json();
    authEnabled = Boolean(cfg.authEnabled);
    loginEnabled = Boolean(cfg.loginEnabled);
    if (cfg.botConfigured) {
      cfgNote.hidden = false;
      cfgNote.textContent = '✅ Bot li ser serverê hatiye sazkirin — token û chat ID bi xwe tên bikaranîn.';
    }
    if (authEnabled && !loginEnabled) {
      authField.hidden = false;
    }
    if (loginEnabled) {
      if (sessionToken) showApp();
      else showLogin();
    } else {
      showApp();
    }
  } catch {
    warn('⚠️ Servera herêmî nehate dîtin. Piştrast bike start-server.bat dixebite (http://localhost:3000).');
    showApp();
  }
}
loadConfig();

function saveOverride() {
  try {
    if (tokenInput.value) localStorage.setItem('mt_token', tokenInput.value);
    else localStorage.removeItem('mt_token');
    if (chatInput.value) localStorage.setItem('mt_chat', chatInput.value);
    else localStorage.removeItem('mt_chat');
    if (authkeyInput.value) localStorage.setItem('mt_auth', authkeyInput.value);
    else localStorage.removeItem('mt_auth');
  } catch {}
}

function renderJob(job) {
  statusBox.hidden = false;
  statusMsg.textContent = job.message || '';
  const total = job.total || 0;
  const done = job.done || 0;
  counter.textContent = total ? `${done}/${total}` : '';

  const pct = total ? Math.round((done / total) * 100) : job.status === 'done' || job.status === 'error' ? 100 : 0;
  barFill.style.width = pct + '%';

  resultsEl.innerHTML = '';
  for (const it of job.items || []) {
    const li = document.createElement('li');
    li.className = it.status;
    const icon = it.status === 'sent' ? '✅' : it.status === 'failed' ? '❌' : it.status === 'sending' ? '📤' : '⬇️';
    const kind = KIND_ICON[it.kind] || '📄';
    const kindLabel = KIND_LABEL[it.kind] || '';
    const detail = it.status === 'failed' ? (it.error || '') : it.status === 'sent' ? 'şand' : it.status === 'sending' ? 'şandin...' : 'daxistin...';
    li.innerHTML =
      `<span class="icon">${icon}</span>` +
      `<span class="u" title="${escapeAttr(it.url)}">${escapeHtml(kind)} ${escapeHtml(kindLabel)} — ${escapeHtml(it.url)}</span>` +
      `<span class="s">${escapeHtml(detail)}</span>`;
    resultsEl.appendChild(li);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) {
  return escapeHtml(s);
}

async function poll(jobId) {
  try {
    const r = await fetch(API_BASE + '/api/job/' + jobId, { headers: authHeaders() });
    if (r.status === 401) {
      if (handle401()) return;
    }
    if (!r.ok) return;
    const job = await r.json();
    renderJob(job);
    if (job.status === 'done' || job.status === 'error') {
      stopPolling();
      sendBtn.disabled = false;
      sendBtn.textContent = '🚀 Bişîne Telegram';
    }
  } catch {}
}

function authHeaders() {
  const h = {};
  if (loginEnabled) {
    if (sessionToken) h['x-session'] = sessionToken;
  } else if (authEnabled && authkeyInput.value) {
    h['x-auth-key'] = authkeyInput.value;
  }
  return h;
}

function handle401() {
  if (loginEnabled) {
    sessionToken = '';
    localStorage.removeItem('mt_session');
    showLogin();
    return true;
  }
  return false;
}

function startPolling(jobId) {
  stopPolling();
  pollTimer = setInterval(() => poll(jobId), 1200);
}
function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = urlInput.value.trim();
  if (!url) {
    urlInput.focus();
    return;
  }
  saveOverride();
  sendBtn.disabled = true;
  sendBtn.textContent = '⏳ Vekirin...';
  statusBox.hidden = false;
  statusMsg.textContent = 'Destpêkirin...';
  counter.textContent = '';
  barFill.style.width = '0%';
  resultsEl.innerHTML = '';

  try {
    const r = await fetch(API_BASE + '/api/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...authHeaders() },
      body: JSON.stringify({
        url,
        botToken: tokenInput.value.trim() || undefined,
        chatId: chatInput.value.trim() || undefined,
      }),
    });
    const data = await r.json();
    if (!r.ok) {
      if (r.status === 401 && handle401()) return;
      statusMsg.textContent = '❌ ' + (data.error || 'Çewtî');
      sendBtn.disabled = false;
      sendBtn.textContent = '🚀 Bişîne Telegram';
      return;
    }
    startPolling(data.jobId);
  } catch (err) {
    statusMsg.textContent = '❌ Têkiliya serverê têk çû (servera herêmî naxebite?).';
    sendBtn.disabled = false;
    sendBtn.textContent = '🚀 Bişîne Telegram';
  }
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginErr.hidden = true;
  try {
    const r = await fetch(API_BASE + '/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user: loginUser.value, pass: loginPass.value }),
    });
    const data = await r.json();
    if (!r.ok) {
      loginErr.textContent = data.error || 'Çewtî';
      loginErr.hidden = false;
      return;
    }
    sessionToken = data.token;
    localStorage.setItem('mt_session', sessionToken);
    loginPass.value = '';
    showApp();
  } catch {
    loginErr.textContent = 'Têkiliya serverê têk çû.';
    loginErr.hidden = false;
  }
});
