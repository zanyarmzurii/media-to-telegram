import express from 'express';
import * as cheerio from 'cheerio';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
app.use(express.json({ limit: '2mb' }));
// CORS — rê dide frontenda Vercel ku ji browser banga servera herêmî bike
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-auth-key, x-session');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const AUTH_KEY = process.env.AUTH_KEY || '';
const LOGIN_USER = process.env.LOGIN_USER || '';
const LOGIN_PASS = process.env.LOGIN_PASS || '';
const loginEnabled = Boolean(LOGIN_USER && LOGIN_PASS);
const SESSION_TTL = 7 * 24 * 3600 * 1000; // 7 roj
const MAX_FILE_MB = parseInt(process.env.MAX_FILE_MB || '50', 10);
const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
const MAX_FILES = parseInt(process.env.MAX_FILES || '100', 10);
const PHOTO_LIMIT = 10 * 1024 * 1024; // Telegram ji bo sendPhoto

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico', 'tiff', 'tif', 'jfif']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi', 'ogv', 'mpg', 'mpeg', '3gp', 'mts', 'm2ts']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'wma', 'mid', 'midi', 'oga', 'weba', 'amr']);

// ---- kargêriyên karg (jobs) ----
const jobs = new Map();

function makeJob(url, botToken, chatId) {
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const job = {
    id,
    url,
    status: 'queued',
    message: 'Li benda destpêkirinê...',
    total: 0,
    done: 0,
    items: [],
    createdAt: Date.now(),
  };
  jobs.set(id, job);
  if (jobs.size > 200) {
    const oldest = [...jobs.values()].sort((a, b) => a.createdAt - b.createdAt)[0];
    jobs.delete(oldest.id);
  }
  return job;
}

// ---- alîkar ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function extOf(url) {
  try {
    const p = new URL(url).pathname.toLowerCase();
    const m = p.match(/\.([a-z0-9]{2,5})(?:$|[?#])/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

function classify(url, hint) {
  if (hint) return hint;
  const ext = extOf(url);
  if (IMAGE_EXT.has(ext)) return 'image';
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  return null;
}

function filenameFromUrl(url, kind) {
  try {
    const u = new URL(url);
    let name = decodeURIComponent(u.pathname.split('/').pop() || '');
    if (!name || !/\.[a-z0-9]{2,5}$/i.test(name)) {
      const extMap = { image: '.jpg', video: '.mp4', audio: '.mp3' };
      name = 'media' + (extMap[kind] || '');
    }
    return name;
  } catch {
    return 'media';
  }
}

async function fetchPage(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} — malper destûr nade`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

function extractMedia($, pageUrl) {
  const found = new Map(); // absoluteUrl -> { kind, source }

  const add = (raw, hint, source) => {
    if (!raw || typeof raw !== 'string') return;
    raw = raw.trim();
    if (!raw || /^(data:|javascript:|about:|blob:)/i.test(raw)) return;
    let abs;
    try {
      abs = new URL(raw, pageUrl).href;
    } catch {
      return;
    }
    if (!/^https?:\/\//i.test(abs)) return;
    const kind = classify(abs, hint);
    if (!kind) return;
    if (!found.has(abs)) found.set(abs, { kind, source });
  };

  const addSrcset = (srcset, hint, source) => {
    if (!srcset) return;
    String(srcset)
      .split(',')
      .forEach((part) => {
        const u = part.trim().split(/\s+/)[0];
        if (u) add(u, hint, source);
      });
  };

  $('img').each((_, el) => {
    const $el = $(el);
    add($el.attr('src'), 'image', 'img');
    add($el.attr('data-src'), 'image', 'img');
    add($el.attr('data-original'), 'image', 'img');
    add($el.attr('data-lazy-src'), 'image', 'img');
    addSrcset($el.attr('srcset') || $el.attr('data-srcset'), 'image', 'img');
  });

  $('video').each((_, el) => {
    const $el = $(el);
    add($el.attr('src'), 'video', 'video');
    add($el.attr('data-src'), 'video', 'video');
    add($el.attr('poster'), 'image', 'video-poster');
    $el.find('source').each((_, s) => add($(s).attr('src'), 'video', 'video-source'));
  });

  $('audio').each((_, el) => {
    const $el = $(el);
    add($el.attr('src'), 'audio', 'audio');
    $el.find('source').each((_, s) => add($(s).attr('src'), 'audio', 'audio-source'));
  });

  $('picture source').each((_, s) => {
    add($(s).attr('src'), 'image', 'picture');
    addSrcset($(s).attr('srcset'), 'image', 'picture');
  });

  $('a[href]').each((_, el) => add($(el).attr('href'), null, 'link'));

  $(
    'meta[property="og:image"], meta[name="twitter:image"], meta[property="og:image:url"], meta[name="twitter:image:src"]'
  ).each((_, el) => add($(el).attr('content'), 'image', 'meta'));
  $('meta[property="og:video"], meta[property="og:video:url"]').each((_, el) =>
    add($(el).attr('content'), 'video', 'meta')
  );
  $('meta[property="og:audio"]').each((_, el) => add($(el).attr('content'), 'audio', 'meta'));

  $('link[rel="image_src"]').each((_, el) => add($(el).attr('href'), 'image', 'link'));
  $('link[rel="preload"][as="image"]').each((_, el) => add($(el).attr('href'), 'image', 'link'));
  $('link[rel="preload"][as="video"]').each((_, el) => add($(el).attr('href'), 'video', 'link'));

  $('[style]').each((_, el) => {
    const style = $(el).attr('style') || '';
    const re = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
    let m;
    while ((m = re.exec(style)) !== null) {
      if (m[2]) add(m[2], 'image', 'style');
    }
  });

  return [...found.entries()].map(([url, v]) => ({ url, kind: v.kind, source: v.source }));
}

async function downloadMedia(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 90000);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        'User-Agent': UA,
        Accept: '*/*',
        Referer: new URL(url).origin,
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const len = res.headers.get('content-length');
    if (len && parseInt(len, 10) > MAX_FILE_BYTES) {
      throw new Error(`Zêde mezin (ji ${MAX_FILE_MB}MB zêdetir)`);
    }
    if (!res.body) throw new Error('Bê naverok');
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_FILE_BYTES) {
        try {
          await reader.cancel();
        } catch {}
        throw new Error(`Zêde mezin (ji ${MAX_FILE_MB}MB zêdetir)`);
      }
      chunks.push(value);
    }
    return { buffer: Buffer.concat(chunks), contentType: res.headers.get('content-type') || '' };
  } finally {
    clearTimeout(t);
  }
}

async function tgGetMe(botToken) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || 'çewtî');
  return data;
}

async function tgSendText(botToken, chatId, text) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`Telegram: ${data.description || 'çewtî'}`);
  return data;
}

async function tgSendFile(botToken, chatId, buffer, url, kind, contentType) {
  let method;
  let field;
  if (kind === 'image') {
    if (buffer.length <= PHOTO_LIMIT) {
      method = 'sendPhoto';
      field = 'photo';
    } else {
      method = 'sendDocument';
      field = 'document';
    }
  } else if (kind === 'video') {
    method = 'sendVideo';
    field = 'video';
  } else if (kind === 'audio') {
    method = 'sendAudio';
    field = 'audio';
  } else {
    method = 'sendDocument';
    field = 'document';
  }

  const filename = filenameFromUrl(url, kind);
  const form = new FormData();
  form.append('chat_id', chatId);
  const blob = new Blob([new Uint8Array(buffer)], {
    type: contentType || 'application/octet-stream',
  });
  form.append(field, blob, filename);

  const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`Telegram: ${data.description || 'çewtî'}`);
  return data;
}

async function processJob(job, botToken, chatId) {
  try {
    job.status = 'checking';
    job.message = 'Kontrolkirina tokenê...';
    try {
      await tgGetMe(botToken);
    } catch (e) {
      job.status = 'error';
      job.message = 'Tokenê bot ne derbasdar e: ' + (e.message || 'çewtî');
      return;
    }

    job.status = 'fetching';
    job.message = 'Vekirina malperê...';
    const html = await fetchPage(job.url);
    const $ = cheerio.load(html);
    const media = extractMedia($, job.url);

    if (media.length === 0) {
      job.status = 'done';
      job.message = 'Mîdya nehate dîtin.';
      return;
    }

    const list = media.slice(0, MAX_FILES);
    job.status = 'sending';
    job.total = list.length;
    job.done = 0;
    job.items = [];
    job.message = `${list.length} mîdya hatin dîtin (${media.length} tevahî).`;

    await tgSendText(
      botToken,
      chatId,
      `📥 Mîdya ji:\n${job.url}\n\n🔢 Hejmar: ${list.length}${media.length > list.length ? ` (ji ${media.length})` : ''}`
    ).catch(() => {});

    const items = job.items;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const item = { url: m.url, kind: m.kind, source: m.source, status: 'downloading' };
      items.push(item);
      job.done = i;
      try {
        const { buffer, contentType } = await downloadMedia(m.url);
        item.status = 'sending';
        item.bytes = buffer.length;
        await tgSendFile(botToken, chatId, buffer, m.url, m.kind, contentType);
        item.status = 'sent';
      } catch (e) {
        item.status = 'failed';
        item.error = e.message || 'çewtî';
      }
      job.done = i + 1;
      await sleep(300);
    }

    const sent = items.filter((i) => i.status === 'sent').length;
    job.status = 'done';
    job.message = `${sent}/${items.length} şandin.`;
    await tgSendText(botToken, chatId, `✅ Dawî: ${sent}/${items.length} mîdya hatin şandin.`).catch(() => {});
  } catch (e) {
    job.status = 'error';
    job.message = e.message || 'Çewtiyek çêbû';
  }
}

// ---- routes ----
function signSession() {
  const payload = Buffer.from(
    JSON.stringify({ u: LOGIN_USER, exp: Date.now() + SESSION_TTL })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', LOGIN_PASS).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySession(token) {
  try {
    if (!token || typeof token !== 'string') return false;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return false;
    const expect = crypto.createHmac('sha256', LOGIN_PASS).update(payload).digest('base64url');
    if (sig !== expect) return false;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.u === LOGIN_USER && data.exp > Date.now();
  } catch {
    return false;
  }
}

function auth(req, res, next) {
  if (loginEnabled) {
    if (verifySession(req.get('x-session'))) return next();
    return res.status(401).json({ error: 'Pêdivî bi têketinê heye.' });
  }
  if (AUTH_KEY) {
    if (req.get('x-auth-key') === AUTH_KEY) return next();
    return res.status(401).json({ error: 'Key ne rast e.' });
  }
  return next();
}

app.get('/healthz', (req, res) => res.json({ ok: true }));

app.post('/api/login', (req, res) => {
  if (!loginEnabled) return res.status(404).json({ error: 'Têketin ne çalak e.' });
  const { user, pass } = req.body || {};
  if (String(user) === LOGIN_USER && String(pass) === LOGIN_PASS) {
    return res.json({ token: signSession() });
  }
  return res.status(401).json({ error: 'Navê bikarhêner an şîfre çewt e.' });
});

app.get('/api/config', (req, res) => {
  res.json({
    botConfigured: Boolean(process.env.BOT_TOKEN && process.env.CHAT_ID),
    authEnabled: Boolean(AUTH_KEY),
    loginEnabled,
  });
});

app.post('/api/send', auth, async (req, res) => {
  const { url, botToken: bodyToken, chatId: bodyChat } = req.body || {};
  const botToken = (bodyToken && String(bodyToken).trim()) || process.env.BOT_TOKEN;
  const chatId = (bodyChat && String(bodyChat).trim()) || process.env.CHAT_ID;

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return res.status(400).json({ error: 'Lînk ne derbasdar e.' });
  }
  if (!/^https?:$/.test(parsed.protocol)) {
    return res.status(400).json({ error: 'Tenê http/https qebûl dibe.' });
  }
  if (!botToken) return res.status(400).json({ error: 'Tokenê bot winda ye.' });
  if (!chatId) return res.status(400).json({ error: 'Chat ID winda ye.' });

  const job = makeJob(parsed.href, botToken, chatId);
  processJob(job, botToken, chatId); // di paş de
  res.json({ jobId: job.id });
});

app.get('/api/job/:id', auth, (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Kar nehate dîtin.' });
  res.json(job);
});

app.listen(PORT, () => {
  console.log(`✅ Media-to-Telegram li ser http://localhost:${PORT} dixebite`);
});
