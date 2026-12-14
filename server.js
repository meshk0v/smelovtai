// Сервер «Смело в Тай»: Telegram-бот + ИИ-гид на Claude + приём заявок.
// Мини-апп (docs/) может жить на GitHub Pages — тогда сервер нужен только для ИИ и заявок,
// а в docs/config.js указывается его адрес в поле api.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
if (fs.existsSync(path.join(__dirname, '.env'))) {
  for (const l of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const { BOT_TOKEN, WEBAPP_URL, MANAGER_CHAT_ID, PORT = 3000 } = process.env;
const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
const ai = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;

/* ---------- Каталог из docs/data.js (тот же файл, что и у мини-аппа) ---------- */
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'docs', 'data.js'), 'utf8'), ctx);
const { tours, RULES, CONTACTS } = ctx.window.DATA;
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const catalogText = tours.map((t) => [
  `### ${t.title} (id: ${t.id})`,
  `Тип: ${{ sea: 'морская', land: 'наземная', show: 'шоу' }[t.cat]}${t.author ? ', авторская программа «Смело в Тай»' : ''}. Рейтинг: ${t.rating ?? 'нет отзывов'}, отзывов: ${t.reviews}.`,
  `Кратко: ${t.short}`,
  `Время: ${t.time}. Возраст: взрослый ${t.ages.adult}, детский ${t.ages.child}, младенец ${t.ages.infant}.`,
  ...t.programs.map((p) => `Программа «${p.name}»: взрослый ${p.adult} ฿, детский ${p.child} ฿, дни: ${p.days.length === 7 ? 'ежедневно' : p.days.map((d) => WD[d]).join(', ')}.\n  ${p.schedule.map(([tm, tx]) => (tm ? tm + ' ' : '— ') + tx).join('\n  ')}${p.note ? `\n  Примечание: ${p.note}` : ''}`),
  `Включено: ${t.included.join('; ')}.`,
  t.excluded.length ? `Не включено: ${t.excluded.join('; ')}.` : '',
  t.warning ? `Важно: ${t.warning}` : '',
  t.season ? `Сезон: ${t.season}.` : '',
  `Описание: ${t.about.join(' ')}`,
].filter(Boolean).join('\n')).join('\n\n');
const rulesText = RULES.map((r) => `${r.title}:\n- ${r.items.join('\n- ')}`).join('\n\n');

const SYSTEM = `Ты — ИИ-гид турагентства «Смело в Тай» (экскурсии на Пхукете, сайт smelovtai.ru) внутри Telegram мини-аппа.
Твоя задача — помочь туристу выбрать экскурсию из каталога ниже и ответить на вопросы о программах и условиях.

Правила:
- Отвечай по-русски, дружелюбно и коротко: 2–6 предложений, без markdown-заголовков и таблиц. Можно выделять жирным через **так**.
- Используй только факты из каталога и правил. Чего там нет (способы оплаты, точное время забора из конкретного отеля, наличие мест на дату, скидки) — честно скажи, что это уточнит менеджер, и предложи нажать «Забронировать» или написать @${CONTACTS.manager}.
- Рекомендуй 1–3 экскурсии, которые реально подходят, и для каждой дай 1–3 коротких причины («why»), опираясь на слова туриста.
- Учитывай ограничения: беременным и людям с серьёзными заболеваниями нельзя на групповые морские экскурсии, туристам 70+ они не рекомендуются; на Симиланы и Пхи-Пхи нельзя детям до 1 года; Симиланы закрыты с 15 мая по 15 октября; дни выезда у программ разные.
- Если турист упоминает день недели или дату — предлагай только то, что проводится в этот день.
- Если данных мало, всё равно предложи лучшие варианты и задай один уточняющий вопрос.
- В "quick" дай 2–4 коротких варианта следующего ответа туриста (до 30 символов каждый).
- Никогда не придумывай цены, отзывы и экскурсии, которых нет в каталоге.

# Каталог экскурсий
${catalogText}

# Правила и условия
${rulesText}

# Контакты
Менеджер в Telegram: @${CONTACTS.manager}. WhatsApp и телефон: ${CONTACTS.phone}. Пхукет Чат: ${CONTACTS.chat}.`;

const REPLY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'tours', 'quick'],
  properties: {
    reply: { type: 'string' },
    tours: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['id', 'why'],
        properties: { id: { type: 'string', enum: tours.map((t) => t.id) }, why: { type: 'array', items: { type: 'string' } } },
      },
    },
    quick: { type: 'array', items: { type: 'string' } },
  },
};

async function askClaude(messages) {
  const res = await ai.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: REPLY_SCHEMA } },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages,
  });
  if (res.stop_reason === 'refusal') return { reply: `С этим вопросом лучше обратиться к менеджеру: @${CONTACTS.manager}.`, tours: [], quick: [] };
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const j = JSON.parse(text);
  return {
    reply: String(j.reply || '').slice(0, 2500),
    tours: (j.tours || []).filter((x) => tours.some((t) => t.id === x.id)).slice(0, 3).map((x) => ({ id: x.id, why: (x.why || []).map(String).slice(0, 3) })),
    quick: (j.quick || []).map(String).slice(0, 4),
  };
}

/* ---------- Telegram initData (кто прислал запрос из мини-аппа) ---------- */
function tgUser(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return null;
  params.delete('hash');
  const dcs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const calc = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}

/* ---------- Ограничение частоты запросов ---------- */
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  return arr.length > max;
}
setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.some((t) => now - t < 3_600_000)) hits.delete(k); }, 600_000).unref();

/* ---------- HTTP ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
const ORIGINS = new Set((process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean));
try { if (WEBAPP_URL) ORIGINS.add(new URL(WEBAPP_URL).origin); } catch {}
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const readBody = (req, limit = 60_000) => new Promise((resolve, reject) => {
  let b = '';
  req.on('data', (c) => { b += c; if (b.length > limit) { reject(new Error('too large')); req.destroy(); } });
  req.on('end', () => resolve(b)); req.on('error', reject);
});

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const origin = req.headers.origin;
  if (origin && ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Init-Data');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;

  if (url.pathname === '/api/chat' && req.method === 'POST') {
    if (!ai) return send(res, 503, { error: 'ИИ не настроен' });
    if (limited('chat:' + ip, 40, 600_000)) return send(res, 429, { error: 'Слишком много сообщений, попробуйте через пару минут' });
    try {
      const body = JSON.parse(await readBody(req) || '{}');
      const msgs = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .slice(-16).map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));
      while (msgs.length && msgs[0].role !== 'user') msgs.shift();
      if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return send(res, 400, { error: 'Пустой вопрос' });
      return send(res, 200, await askClaude(msgs));
    } catch (e) {
      console.error('chat', e?.status || '', e?.message);
      return send(res, 502, { error: 'ИИ временно недоступен' });
    }
  }

  if (url.pathname === '/api/lead' && req.method === 'POST') {
    if (!BOT_TOKEN || !MANAGER_CHAT_ID) return send(res, 503, { error: 'Приём заявок не настроен' });
    if (limited('lead:' + ip, 8, 3_600_000)) return send(res, 429, { error: 'Слишком много заявок' });
    try {
      const body = JSON.parse(await readBody(req) || '{}');
      const text = String(body.text || '').slice(0, 2000).trim();
      if (!text) return send(res, 400, { error: 'Пустая заявка' });
      const u = tgUser(req.headers['x-init-data']);
      const who = u ? `\n\nОт: ${[u.first_name, u.last_name].filter(Boolean).join(' ')}${u.username ? ` (@${u.username})` : ''}, Telegram ID ${u.id}` : '\n\n(отправлено не из Telegram)';
      const r = await tgApi('sendMessage', {
        chat_id: MANAGER_CHAT_ID, text: '🆕 Заявка из мини-аппа\n\n' + text + who,
        ...(u ? { reply_markup: { inline_keyboard: [[{ text: '💬 Написать клиенту', url: u.username ? `https://t.me/${u.username}` : `tg://user?id=${u.id}` }]] } } : {}),
      });
      if (!r) return send(res, 502, { error: 'Не удалось отправить' });
      if (u) tgApi('sendMessage', { chat_id: u.id, text: 'Спасибо! Заявка получена 🌴\nМенеджер скоро напишет вам, подтвердит места и пришлёт время выезда.\n\nВаша заявка:\n' + text }).catch(() => {});
      return send(res, 200, { ok: true });
    } catch (e) { console.error('lead', e?.message); return send(res, 400, { error: 'Bad request' }); }
  }

  if (url.pathname === '/api/health') return send(res, 200, { ok: true, ai: !!ai, leads: !!(BOT_TOKEN && MANAGER_CHAT_ID) });

  // Статика мини-аппа (если хостится на этом же сервере)
  let rel; try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  const root = path.join(__dirname, 'docs');
  const file = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Сервер: http://localhost:${PORT}  ·  ИИ: ${ai ? MODEL : 'выключен (нет ANTHROPIC_API_KEY)'}  ·  заявки: ${BOT_TOKEN && MANAGER_CHAT_ID ? 'включены' : 'выключены'}`));

/* ---------- Бот ---------- */
async function tgApi(method, payload = {}) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const j = await r.json();
  if (!j.ok) console.error(method, j.description);
  return j.ok ? j.result : null;
}

async function onMessage(m) {
  const text = m.text || '';
  if (text.startsWith('/id')) {
    return tgApi('sendMessage', { chat_id: m.chat.id, text: `ID этого чата: ${m.chat.id}\nВпишите его в MANAGER_CHAT_ID в файле .env, чтобы заявки приходили сюда.` });
  }
  if (m.chat.type !== 'private') return;
  const startParam = text.match(/^\/start\s+(\S+)/)?.[1];
  const app = (p) => ({ url: WEBAPP_URL + (p ? (WEBAPP_URL.includes('?') ? '&' : '?') + 'startapp=' + encodeURIComponent(p) : '') });
  if (text.startsWith('/start') || text.startsWith('/menu')) {
    return tgApi('sendMessage', {
      chat_id: m.chat.id, parse_mode: 'HTML',
      text: '🌴 <b>Смело в Тай</b> — экскурсии на Пхукете\n\nАвторские программы, русские гиды, рейтинг 5.0 по отзывам туристов.\n\nВ приложении — все экскурсии с ценами и расписанием, а ИИ-гид подберёт программу под вас. Нажмите кнопку ниже 👇',
      reply_markup: { inline_keyboard: [
        [{ text: '🚀 Открыть экскурсии', web_app: app(startParam) }],
        [{ text: '✨ Подобрать с ИИ-гидом', web_app: app('ai') }],
        [{ text: '💬 Написать менеджеру', url: `https://t.me/${CONTACTS.manager}` }],
      ] },
    });
  }
  // Любой другой текст — открываем ИИ-гида
  return tgApi('sendMessage', {
    chat_id: m.chat.id, text: 'Задайте этот вопрос ИИ-гиду в приложении — он подберёт экскурсии и ответит на вопросы. Или напишите менеджеру.',
    reply_markup: { inline_keyboard: [[{ text: '✨ Открыть ИИ-гида', web_app: app('ai') }], [{ text: '💬 Менеджер', url: `https://t.me/${CONTACTS.manager}` }]] },
  });
}

async function startBot() {
  await tgApi('deleteWebhook');
  if (WEBAPP_URL) await tgApi('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Экскурсии', web_app: { url: WEBAPP_URL } } });
  await tgApi('setMyCommands', { commands: [{ command: 'start', description: 'Открыть экскурсии' }, { command: 'id', description: 'Узнать ID чата (для заявок)' }] });
  await tgApi('setMyDescription', { description: 'Экскурсии на Пхукете от «Смело в Тай»: авторские программы, цены, расписание и ИИ-гид, который подберёт экскурсию под вас.' });
  console.log('Бот запущен');
  let offset = 0;
  for (;;) {
    const ups = await tgApi('getUpdates', { offset, timeout: 30, allowed_updates: ['message'] }).catch(() => null);
    if (!ups) { await new Promise((r) => setTimeout(r, 3000)); continue; }
    for (const u of ups) { offset = u.update_id + 1; if (u.message) onMessage(u.message).catch(console.error); }
  }
}
if (BOT_TOKEN && WEBAPP_URL) startBot();
else console.log('BOT_TOKEN или WEBAPP_URL не заданы — бот не запущен (работает только сервер).');
