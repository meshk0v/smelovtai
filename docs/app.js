(() => {
  const { tours, CATS, RULES, CONTACTS } = window.DATA;
  const A = window.Assistant;
  const CFG = window.CONFIG || {};
  const tg = window.Telegram?.WebApp;
  const inTg = !!(tg && tg.initData);
  const byId = Object.fromEntries(tours.map((t) => [t.id, t]));
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = A.fmt;
  const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const TOTAL_REVIEWS = tours.reduce((s, t) => s + t.reviews, 0);
  const haptic = (t = 'light') => { try { tg?.HapticFeedback?.impactOccurred(t); } catch {} };
  const ok = () => { try { tg?.HapticFeedback?.notificationOccurred('success'); } catch {} };

  const I = {
    heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" style="width:14px;height:14px"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    tg: '<svg viewBox="0 0 24 24"><path d="M21 4 3 11l6 2 2 6 3-4 5 4z"/></svg>',
    wa: '<svg viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  };

  /* ---------- Telegram ---------- */
  if (tg) {
    try {
      tg.ready(); tg.expand();
      tg.disableVerticalSwipes?.();
      tg.setHeaderColor?.('bg_color');
    } catch {}
  }
  function applyTheme() {
    const dark = tg?.colorScheme === 'dark' || (!inTg && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    try { tg?.setHeaderColor?.(bg); tg?.setBackgroundColor?.(bg); tg?.setBottomBarColor?.(bg); } catch {}
    $('meta[name=theme-color]').setAttribute('content', bg);
  }
  applyTheme();
  tg?.onEvent?.('themeChanged', applyTheme);

  const openLink = (url) => {
    if (/^https:\/\/t\.me\//.test(url) && tg?.openTelegramLink && inTg) tg.openTelegramLink(url);
    else if (tg?.openLink && inTg) tg.openLink(url);
    else window.open(url, '_blank', 'noopener');
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="http"]');
    if (a && inTg) { e.preventDefault(); openLink(a.href); }
  });

  /* ---------- Избранное (localStorage + облако Telegram) ---------- */
  let favs = new Set(JSON.parse(localStorage.getItem('favs') || '[]'));
  try {
    tg?.CloudStorage?.getItem('favs', (err, v) => {
      if (!err && v) { try { JSON.parse(v).forEach((x) => favs.add(x)); saveFavs(false); refreshFavButtons(); } catch {} }
    });
  } catch {}
  function saveFavs(cloud = true) {
    const v = JSON.stringify([...favs].filter((x) => byId[x]));
    localStorage.setItem('favs', v);
    if (cloud) try { tg?.CloudStorage?.setItem('favs', v); } catch {}
  }
  function toggleFav(id) {
    if (favs.has(id)) { favs.delete(id); toast('Убрано из избранного'); } else { favs.add(id); toast('Добавлено в избранное ❤️'); }
    haptic('medium'); saveFavs(); refreshFavButtons(); favBadge(true);
    if (cur === 'fav') render('fav');
  }
  function refreshFavButtons() {
    favBadge(false);
    document.querySelectorAll('[data-fav]').forEach((b) => b.classList.toggle('on', favs.has(b.dataset.fav)));
  }

  /* ---------- Навигация ---------- */
  const screens = $('#screens');
  let cur = 'home';
  const stack = []; // открытые страницы туров
  const scrollPos = {};
  function show(tab) {
    scrollPos[cur] = window.scrollY;
    cur = tab; stack.length = 0;
    document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    moveInd();
    render(tab);
    window.scrollTo(0, tab === 'ai' ? document.body.scrollHeight : 0);
    syncChrome();
  }
  function moveInd() {
    const ind = $('#tbInd'), b = $('.tabbar button.on');
    if (!ind || !b) return;
    ind.style.width = b.offsetWidth + 'px';
    ind.style.transform = `translateX(${b.offsetLeft - 6}px)`;
    ind.style.opacity = b.classList.contains('ai') ? '0' : '1';
  }
  window.addEventListener('resize', moveInd);
  document.fonts?.ready.then(moveInd);
  function favBadge(pop) {
    const el = $('#favBadge'); if (!el) return;
    const n = [...favs].filter((x) => byId[x]).length;
    el.hidden = !n; el.textContent = n;
    if (pop && n) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
  $('#tabbar').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]'); if (!b) return;
    if (b.dataset.tab === cur && !stack.length) return window.scrollTo({ top: b.dataset.tab === 'ai' ? document.body.scrollHeight : 0, behavior: 'smooth' });
    try { tg?.HapticFeedback?.selectionChanged(); } catch {}
    show(b.dataset.tab);
  });

  function render(tab) {
    const html = { home: homeHtml, catalog: catalogHtml, ai: aiHtml, fav: favHtml, info: infoHtml }[tab]();
    screens.innerHTML = html;
    after[tab]?.();
  }
  const after = {};

  function openTour(id, push = true) {
    const t = byId[id]; if (!t) return;
    haptic();
    if (push) { scrollPos[cur] = window.scrollY; stack.push({ tab: cur, id }); }
    screens.innerHTML = tourHtml(t);
    window.scrollTo(0, 0);
    bindTour(t);
    syncChrome();
  }
  function goBack() {
    if ($('#viewer:not([hidden])')) return closeViewer();
    if (!$('#sheet').hidden) return closeSheet();
    if (!stack.length) return;
    const { tab } = stack.pop();
    if (stack.length) openTour(stack[stack.length - 1].id, false);
    else { render(tab); window.scrollTo(0, scrollPos[tab] || 0); }
    syncChrome();
  }
  tg?.BackButton?.onClick?.(goBack);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') goBack(); });

  function syncChrome() {
    const inTour = stack.length > 0;
    const sheetOpen = !$('#sheet').hidden;
    $('#tabbar').classList.toggle('hide', inTour);
    try { (inTour || sheetOpen) ? tg?.BackButton?.show() : tg?.BackButton?.hide(); } catch {}
    const t = inTour ? byId[stack[stack.length - 1].id] : null;
    if (inTg && tg.MainButton) {
      tg.MainButton.offClick(mainClick);
      if (t && !sheetOpen) {
        tg.MainButton.setParams({ text: `Забронировать · от ${fmt(A.minPrice(t))} ฿`, color: '#ef3b36', text_color: '#ffffff', is_visible: true, is_active: true });
        tg.MainButton.onClick(mainClick);
        document.body.classList.add('tg-main');
      } else { tg.MainButton.hide(); document.body.classList.remove('tg-main'); }
    }
  }
  function mainClick() { const t = byId[stack[stack.length - 1]?.id]; if (t) openBooking(t); }

  /* ---------- Общие куски ---------- */
  const catName = (t) => ({ sea: 'Морская', land: 'Наземная', show: 'Шоу' }[t.cat]);
  const priceFrom = (t) => `от ${fmt(A.minPrice(t))} ฿`;
  function card(t) {
    return `<div class="card" data-open="${t.id}" role="button">
      <div class="ph"><img src="${t.cover}" alt="" loading="lazy">
        <div class="tags">${t.author ? '<span class="tag">Авторская</span>' : ''}<span class="tag light">${catName(t)}</span></div>
      </div>
      <button class="fav-btn ${favs.has(t.id) ? 'on' : ''}" data-fav="${t.id}" aria-label="В избранное">${I.heart}</button>
      <div class="body">
        <h3>${esc(t.title)}</h3>
        <p>${esc(t.short)}</p>
        <div class="row">
          <div class="facts">${t.rating ? `<span>★ ${t.rating.toFixed(1)} · ${t.reviews}</span>` : ''}<span>${A.dayList(t)}</span></div>
          <div class="price"><small>от </small>${fmt(A.minPrice(t))} ฿</div>
        </div>
      </div>
    </div>`;
  }
  screens.addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) { e.stopPropagation(); return toggleFav(fav.dataset.fav); }
    const o = e.target.closest('[data-open]');
    if (o) return openTour(o.dataset.open);
  });

  /* ---------- Главная ---------- */
  const MOODS = [
    ['🏝', 'Море и острова', { cat: 'sea' }],
    ['🐘', 'Слоны и джунгли', { q: 'слон' }],
    ['👨‍👩‍👧', 'С детьми', { ask: 'Едем с детьми, хотим что-нибудь интересное и не слишком утомительное' }],
    ['⏱', 'Без долгой дороги', { ask: 'Хочу красивые места, но без долгой дороги' }],
    ['🌙', 'Вечером', { cat: 'show' }],
    ['💸', 'До 1 500 ฿', { max: 1500 }],
  ];
  function homeHtml() {
    const hits = tours.filter((t) => t.author);
    const revs = tours.flatMap((t) => t.reviewList.map((r) => ({ ...r, t }))).sort(() => 0.5 - Math.random()).slice(0, 8);
    return `<section class="screen">
      <div class="top"><img class="logo" src="img/logo.png" alt="Смело в Тай"><span class="rate-pill"><b>★</b> 5.0 · ${A.plural(TOTAL_REVIEWS, 'отзыв', 'отзыва', 'отзывов')}</span></div>
      <div class="hello"><h1>Экскурсии на Пхукете <em>смело</em> и&nbsp;без&nbsp;толп</h1><p>Авторские программы, русские гиды и всё включено — от трансфера до обеда.</p></div>

      <div class="ai-hero">
        <span class="badge">✨ ИИ-гид</span>
        <h2>Подберу экскурсию под вас за минуту</h2>
        <p>Напишите, как любите отдыхать, — я сравню все программы и объясню выбор.</p>
        <form class="ask" id="heroAsk"><input id="heroInput" placeholder="Например: вдвоём, море и снорклинг" autocomplete="off"><button aria-label="Спросить">${I.send}</button></form>
        <div class="sugg">${['С детьми 5 и 8 лет', 'Укачивает в море', 'Самое красивое'].map((s) => `<button data-ask="${esc(s)}">${s}</button>`).join('')}</div>
      </div>

      <div class="sec"><div class="sec-h"><h2>🔥 Хиты — авторские программы</h2></div>
        <div class="hscroll">${hits.map((t) => `<button class="hit" data-open="${t.id}"><img src="${t.cover}" alt=""><span class="tag">★ ${t.rating.toFixed(1)} · ${A.plural(t.reviews, 'отзыв', 'отзыва', 'отзывов')}</span>
          <div class="in"><h3>${esc(t.title)}</h3><div class="meta"><span>${A.dayList(t)}</span><span class="price">${priceFrom(t)}</span></div></div></button>`).join('')}</div>
      </div>

      <div class="sec"><div class="sec-h"><h2>Под настроение</h2></div>
        <div class="moods">${MOODS.map(([e, n], i) => `<button class="mood" data-mood="${i}"><i>${e}</i>${n}</button>`).join('')}</div>
      </div>

      <div class="sec"><div class="why">
        <div><b>5.0</b><span>${A.plural(TOTAL_REVIEWS, 'отзыв', 'отзыва', 'отзывов')} на сайте</span></div>
        <div><b>RU</b><span>Русские гиды на всех программах</span></div>
        <div><b>${tours.length}</b><span>Программ: море, джунгли, шоу</span></div>
      </div></div>

      <div class="sec"><div class="sec-h"><h2>Все экскурсии</h2><button data-tabgo="catalog">Смотреть все</button></div>
        <div class="hscroll">${tours.filter((t) => !t.author).map((t) => `<div style="width:270px">${card(t)}</div>`).join('')}</div>
      </div>

      <div class="sec"><div class="sec-h"><h2>Отзывы туристов</h2></div>
        <div class="hscroll">${revs.map(revHtml).join('')}</div>
      </div>

      <div class="sec"><div class="contact-card"><h3>Нужна помощь с выбором?</h3><p>Менеджер ответит в Telegram или WhatsApp и поможет собрать программу на весь отпуск.</p>
        <div class="btn-row"><a class="btn tg" href="https://t.me/${CONTACTS.manager}">${I.tg} Telegram</a><a class="btn wa" href="${CONTACTS.whatsapp}">${I.wa} WhatsApp</a></div></div></div>
      <div class="foot">© 2022–2026 Смело в Тай · <a href="${CONTACTS.site}">smelovtai.ru</a></div>
    </section>`;
  }
  function revHtml(r) {
    return `<div class="rev"><div class="who"><span class="ava">${esc(r.name[0])}</span><div><b>${esc(r.name)}</b><span>${esc(r.date)}</span></div></div>
      <div class="stars">★★★★★</div><p>${esc(r.text)}</p>${r.t ? `<button class="tr" data-open="${r.t.id}">${esc(r.t.title)} →</button>` : ''}</div>`;
  }
  after.home = () => {
    $('#heroAsk').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#heroInput').value.trim(); if (v) askAI(v); });
    screens.querySelectorAll('[data-ask]').forEach((b) => b.addEventListener('click', () => askAI(b.dataset.ask)));
    screens.querySelectorAll('[data-mood]').forEach((b) => b.addEventListener('click', () => {
      const m = MOODS[b.dataset.mood][2]; haptic();
      if (m.ask) return askAI(m.ask);
      filt = { cat: m.cat || 'all', q: m.q || '', day: null, max: m.max || null };
      show('catalog');
    }));
    screens.querySelector('[data-tabgo]').addEventListener('click', () => show('catalog'));
  };

  /* ---------- Каталог ---------- */
  let filt = { cat: 'all', q: '', day: null, max: null };
  function nextDays(n) {
    const out = []; const d = new Date(); d.setHours(12, 0, 0, 0);
    for (let i = 0; i < n; i++) { out.push(new Date(d)); d.setDate(d.getDate() + 1); }
    return out;
  }
  function filtered() {
    const q = filt.q.toLowerCase().replace(/ё/g, 'е');
    return tours.filter((t) => {
      if (filt.cat === 'author' && !t.author) return false;
      if (!['all', 'author'].includes(filt.cat) && t.cat !== filt.cat) return false;
      if (filt.max && A.minPrice(t) > filt.max) return false;
      if (filt.day && !A.runsOn(t, filt.day.getDay())) return false;
      if (q) {
        const hay = [t.title, t.short, t.lead, ...t.highlights, ...t.about].join(' ').toLowerCase().replace(/ё/g, 'е');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  function catalogHtml() {
    return `<section class="screen">
      <div class="page-h"><h1>Экскурсии</h1><p>${tours.length} программ на Пхукете и вокруг</p></div>
      <label class="search">${I.search}<input id="q" placeholder="Слоны, Майя Бэй, снорклинг…" value="${esc(filt.q)}" autocomplete="off"></label>
      <div class="chips" id="cats">${CATS.map((c) => `<button class="chip ${filt.cat === c.id ? 'on' : ''}" data-cat="${c.id}">${c.name}</button>`).join('')}</div>
      <div class="days" id="days">${nextDays(14).map((d, i) => `<button class="day ${filt.day && filt.day.toDateString() === d.toDateString() ? 'on' : ''}" data-day="${i}"><small>${i === 0 ? 'сег' : i === 1 ? 'завт' : WD[d.getDay()]}</small><b>${d.getDate()}</b></button>`).join('')}</div>
      <div id="listWrap"></div>
    </section>`;
  }
  function drawList() {
    const list = filtered();
    const notes = [];
    if (filt.day) notes.push(`Выезды ${filt.day.getDate()} ${MONTHS[filt.day.getMonth()]}`);
    if (filt.max) notes.push(`до ${fmt(filt.max)} ฿`);
    $('#listWrap').innerHTML = (notes.length ? `<div class="filters-note"><span>${notes.join(' · ')}</span><button id="clr">Сбросить</button></div>` : '') +
      (list.length ? `<div class="list">${list.map(card).join('')}</div>` : `<div class="empty"><b>🌴</b>Ничего не нашлось. Попробуйте другой фильтр или спросите ИИ-гида.</div>`);
    $('#clr')?.addEventListener('click', () => { filt = { cat: 'all', q: '', day: null, max: null }; render('catalog'); });
  }
  after.catalog = () => {
    drawList();
    $('#q').addEventListener('input', (e) => { filt.q = e.target.value.trim(); drawList(); });
    $('#cats').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]'); if (!b) return; haptic();
      filt.cat = b.dataset.cat; $('#cats').querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b)); drawList();
    });
    const days = nextDays(14);
    $('#days').addEventListener('click', (e) => {
      const b = e.target.closest('[data-day]'); if (!b) return; haptic();
      const d = days[b.dataset.day];
      filt.day = filt.day && filt.day.toDateString() === d.toDateString() ? null : d;
      $('#days').querySelectorAll('.day').forEach((x) => x.classList.toggle('on', filt.day && x === b)); drawList();
    });
  };

  /* ---------- Страница экскурсии ---------- */
  let progIdx = 0;
  function tourHtml(t) {
    progIdx = 0;
    const ages = t.cat === 'show' ? 'Дети до 100 см — бесплатно' : `Взрослый ${t.ages.adult}, детский ${t.ages.child}`;
    return `<section class="screen tour">
      <div class="gallery">
        <div class="slides" id="slides">${t.gallery.map((g, i) => `<img src="${g}" alt="" ${i ? 'loading="lazy"' : ''} data-zoom="${i}">`).join('')}</div>
        ${t.gallery.length > 1 ? `<div class="dots" id="dots">${t.gallery.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
        <div class="gtop"><button class="round" id="tBack" aria-label="Назад" ${inTg ? 'style="visibility:hidden"' : ''}>${I.back}</button>
          <span style="display:flex;gap:8px"><button class="round" id="tShare" aria-label="Поделиться">${I.share}</button><button class="round ${favs.has(t.id) ? 'on' : ''}" data-fav="${t.id}" aria-label="В избранное">${I.heart}</button></span></div>
      </div>
      <div class="head">
        ${t.author ? '<span class="tag">Авторская программа</span> ' : ''}<span class="tag sea">${catName(t)}</span>
        <h1 style="margin-top:10px">${esc(t.title)}</h1>
        <div class="sub">${t.rating ? `<span class="st">★ ${t.rating.toFixed(1)}</span><span>${A.plural(t.reviews, 'отзыв', 'отзыва', 'отзывов')}</span>·` : '<span>Новая программа</span>·'}<span>${priceFrom(t)}</span></div>
        <p class="lead">${esc(t.lead)}</p>
      </div>
      <div class="qf">
        <div><small>Время</small><b>${esc(t.time)}</b></div>
        <div><small>Выезды</small><b>${A.dayList(t)}</b></div>
        <div><small>Возраст</small><b>${esc(ages)}</b></div>
      </div>
      <div class="hl">${t.highlights.map((h) => `<span>${esc(h)}</span>`).join('')}</div>
      ${t.warning ? `<div class="warn"><span>⚠️</span><span>${esc(t.warning)}</span></div>` : ''}
      ${t.season ? `<div class="warn"><span>📅</span><span>${esc(t.season)}</span></div>` : ''}

      <div class="sec"><div class="sec-h"><h2>Программа и цены</h2></div>
        ${t.programs.length > 1 ? `<div class="tabs" id="ptabs">${t.programs.map((p, i) => `<button class="chip ${i ? '' : 'on'}" data-p="${i}">${esc(p.name)}</button>`).join('')}</div>` : ''}
        <div id="prog">${progHtml(t.programs[0])}</div>
      </div>

      <div class="sec"><div class="box">
        ${t.included.length ? `<details open><summary>Включено</summary><ul class="ck">${t.included.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
        ${t.excluded.length ? `<details><summary>Оплачивается отдельно</summary><ul class="ck no">${t.excluded.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
        ${t.bring.length ? `<details><summary>Взять с собой</summary><ul class="ck dot">${t.bring.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
        <details><summary>Условия и отмена</summary><ul class="ck dot">${RULES.slice(1).flatMap((r) => r.items).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>
      </div></div>

      <div class="sec"><div class="sec-h"><h2>Об экскурсии</h2></div><div class="pad about">${t.about.map((p) => `<p>${esc(p)}</p>`).join('')}</div></div>

      ${t.videos.length || t.instagram ? `<div class="sec"><div class="sec-h"><h2>Видео</h2></div><div class="vids">
        ${t.videos.map((v) => `<a class="vid" href="https://www.youtube.com/watch?v=${v}"><img src="https://i.ytimg.com/vi/${v}/hqdefault.jpg" alt="" loading="lazy"></a>`).join('')}
        ${t.instagram ? `<a class="vid" href="${t.instagram}"><img src="${t.cover}" alt=""></a>` : ''}</div></div>` : ''}

      ${t.reviewList.length ? `<div class="sec"><div class="sec-h"><h2>Отзывы · ${t.reviews}</h2><a href="${t.url}#reviews" style="color:var(--red);font-weight:700;font-size:14px;text-decoration:none">Все на сайте</a></div>
        <div class="hscroll">${t.reviewList.map((r) => revHtml(r)).join('')}</div></div>` : ''}

      <div class="sec pad"><button class="btn wide" id="askAbout">✨ Спросить ИИ-гида об этой экскурсии</button></div>
      <div class="book-bar"><div class="p"><small>за взрослого</small><b>${priceFrom(t)}</b></div><button class="btn red" id="bookBtn">Забронировать</button></div>
      <div style="height:80px"></div>
    </section>`;
  }
  function progHtml(p) {
    return `<div class="prog">
      <div class="pr"><div><small>Взрослый</small><b>${fmt(p.adult)} ฿</b></div><div style="text-align:right"><small>Детский</small><b style="font-size:18px">${fmt(p.child)} ฿</b></div></div>
      <div style="margin:-4px 0 14px"><small style="color:var(--ink3);font-weight:700;font-size:12px">ДНИ ВЫЕЗДА · ${esc(p.guide)}</small>
        <div class="wd">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<i class="${p.days.includes(d) ? 'on' : ''}">${WD[d]}</i>`).join('')}</div></div>
      <div class="tl">${p.schedule.map(([tm, tx]) => `<div class="${tm ? 't' : ''}">${tm ? `<time>${tm}</time>` : ''}${esc(tx)}</div>`).join('')}</div>
      ${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}
      <div class="note" style="margin-top:8px">Программа может меняться из-за погоды, приливов и отливов.</div>
    </div>`;
  }
  function bindTour(t) {
    const sl = $('#slides'), dots = $('#dots');
    sl.addEventListener('scroll', () => {
      if (!dots) return;
      const i = Math.round(sl.scrollLeft / sl.clientWidth);
      dots.querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === i));
    }, { passive: true });
    sl.addEventListener('click', (e) => { const im = e.target.closest('[data-zoom]'); if (im) openViewer(t, +im.dataset.zoom); });
    $('#tBack').addEventListener('click', goBack);
    $('#tShare').addEventListener('click', () => shareTour(t));
    $('#ptabs')?.addEventListener('click', (e) => {
      const b = e.target.closest('[data-p]'); if (!b) return; haptic();
      progIdx = +b.dataset.p;
      $('#ptabs').querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b));
      $('#prog').innerHTML = progHtml(t.programs[progIdx]);
    });
    $('#bookBtn').addEventListener('click', () => openBooking(t));
    $('#askAbout').addEventListener('click', () => askAI(`Расскажи про «${t.title}»: кому подойдёт и что важно знать?`));
  }
  function shareTour(t) {
    const link = CFG.botUsername && CFG.appName ? `https://t.me/${CFG.botUsername}/${CFG.appName}?startapp=t_${t.id}` : t.url;
    const text = `${t.title} — ${priceFrom(t)}. ${t.short}`;
    if (inTg) openLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`);
    else if (navigator.share) navigator.share({ title: t.title, text, url: link }).catch(() => {});
    else { copy(`${text}\n${link}`); toast('Ссылка скопирована'); }
  }

  /* ---------- Просмотр фото ---------- */
  function openViewer(t, i) {
    const v = $('#viewer');
    v.innerHTML = `<div class="slides">${t.gallery.map((g) => `<img src="${g}" alt="">`).join('')}</div><button class="round x" aria-label="Закрыть">✕</button>`;
    v.hidden = false;
    const sl = v.querySelector('.slides'); sl.scrollLeft = i * sl.clientWidth;
    v.querySelector('.x').addEventListener('click', closeViewer);
    try { tg?.BackButton?.show(); } catch {}
  }
  function closeViewer() { $('#viewer').hidden = true; $('#viewer').innerHTML = ''; syncChrome(); }

  /* ---------- Бронирование ---------- */
  let bk;
  function openBooking(t) {
    haptic('medium');
    const p = t.programs[progIdx] || t.programs[0];
    const days = nextDays(45);
    const first = days.find((d) => p.days.includes(d.getDay()) && d.toDateString() !== new Date().toDateString());
    const u = tg?.initDataUnsafe?.user;
    bk = { t, pi: t.programs.indexOf(p), date: first, ad: 2, ch: 0, inf: 0, name: u ? [u.first_name, u.last_name].filter(Boolean).join(' ') : '', hotel: '', contact: u?.username ? '@' + u.username : '', comment: '' };
    drawBooking();
    $('#sheet').hidden = false;
    document.body.style.overflow = 'hidden';
    syncChrome();
  }
  function drawBooking() {
    const { t } = bk; const p = t.programs[bk.pi];
    const days = nextDays(45);
    const total = bk.ad * p.adult + bk.ch * p.child;
    $('#sheetBody').innerHTML = `
      <h2>${esc(t.title)}</h2><p class="muted">Заявка уйдёт менеджеру — он подтвердит места и время выезда из вашего отеля.</p>
      ${t.programs.length > 1 ? `<div class="fld"><label>Программа</label><div class="opts">${t.programs.map((x, i) => `<button class="opt ${i === bk.pi ? 'on' : ''}" data-pi="${i}"><span>${esc(x.name)}<small>${A.dayList({ programs: [x] })}</small></span><span>${fmt(x.adult)} ฿</span></button>`).join('')}</div></div>` : ''}
      <div class="fld"><label>Дата</label><div class="dates">${days.map((d, i) => {
        const okd = p.days.includes(d.getDay());
        const on = bk.date && d.toDateString() === bk.date.toDateString();
        return `<button class="day ${on ? 'on' : ''}" data-d="${i}" ${okd ? '' : 'disabled'}><small>${WD[d.getDay()]}</small><b>${d.getDate()}</b></button>`;
      }).join('')}</div>${bk.date ? `<small style="color:var(--ink2);display:block;margin-top:6px">${WD[bk.date.getDay()]}, ${bk.date.getDate()} ${MONTHS[bk.date.getMonth()]}</small>` : ''}</div>
      <div class="fld"><label>Гости</label>
        ${cnt('ad', 'Взрослые', t.cat === 'show' ? '' : t.ages.adult, p.adult)}
        ${cnt('ch', 'Дети', t.cat === 'show' ? '' : t.ages.child, p.child)}
        ${cnt('inf', t.cat === 'show' ? 'Дети до 100 см' : 'Младенцы', t.cat === 'show' ? 'бесплатно' : t.ages.infant, null)}
      </div>
      <div class="fld"><label>Отель или район</label><input id="bHotel" placeholder="Например: Ката, отель …" value="${esc(bk.hotel)}"></div>
      <div class="fld"><label>Имя</label><input id="bName" placeholder="Как к вам обращаться" value="${esc(bk.name)}"></div>
      <div class="fld"><label>Контакт для связи</label><input id="bContact" placeholder="@username или телефон" value="${esc(bk.contact)}"></div>
      <div class="fld"><label>Комментарий</label><textarea id="bComment" placeholder="Аллергии, возраст детей, пожелания">${esc(bk.comment)}</textarea></div>
      <div class="total"><div><small>Итого по прайсу</small><b>${fmt(total)} ฿</b></div><small style="text-align:right">без доплаты за трансфер<br>из удалённых районов</small></div>
      <div class="send-btns">
        ${CFG.api ? `<button class="btn red wide" id="sendApi">Отправить заявку</button>` : ''}
        <button class="btn tg wide" id="sendTg">${I.tg} ${CFG.api ? 'Написать менеджеру в Telegram' : 'Отправить в Telegram'}</button>
        <button class="btn wa wide" id="sendWa">${I.wa} Отправить в WhatsApp</button>
      </div>
      <p class="fine">Перенос даты бесплатно не позднее чем за 24 часа. Отмена раньше чем за 24 часа — удержание 500 ฿ с человека.</p>`;
    const sb = $('#sheetBody');
    sb.querySelectorAll('[data-pi]').forEach((b) => b.addEventListener('click', () => {
      keep(); bk.pi = +b.dataset.pi; const np = t.programs[bk.pi];
      if (bk.date && !np.days.includes(bk.date.getDay())) bk.date = days.find((d) => np.days.includes(d.getDay()) && d > new Date());
      haptic(); drawBooking();
    }));
    sb.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { keep(); bk.date = days[b.dataset.d]; haptic(); drawBooking(); }));
    sb.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => {
      keep(); const k = b.dataset.c; const v = bk[k] + (+b.dataset.v);
      bk[k] = Math.max(k === 'ad' ? 1 : 0, Math.min(20, v)); haptic(); drawBooking();
    }));
    $('#sendTg').addEventListener('click', () => send('tg'));
    $('#sendWa').addEventListener('click', () => send('wa'));
    $('#sendApi')?.addEventListener('click', () => send('api'));
  }
  const cnt = (k, name, sub, price) => `<div class="cnt"><div><b>${name}</b><small>${esc(sub || '')}${price ? ` · ${fmt(price)} ฿` : ''}</small></div>
    <div class="stp"><button data-c="${k}" data-v="-1">−</button><span>${bk[k]}</span><button data-c="${k}" data-v="1">+</button></div></div>`;
  function keep() {
    bk.hotel = $('#bHotel')?.value.trim() ?? bk.hotel;
    bk.name = $('#bName')?.value.trim() ?? bk.name;
    bk.contact = $('#bContact')?.value.trim() ?? bk.contact;
    bk.comment = $('#bComment')?.value.trim() ?? bk.comment;
  }
  function leadText() {
    const { t } = bk; const p = t.programs[bk.pi];
    const total = bk.ad * p.adult + bk.ch * p.child;
    const d = bk.date ? `${WD[bk.date.getDay()]}, ${bk.date.getDate()} ${MONTHS[bk.date.getMonth()]} ${bk.date.getFullYear()}` : 'уточню';
    return [
      'Здравствуйте! Хочу забронировать экскурсию.',
      `Экскурсия: ${t.title}${t.programs.length > 1 ? ` (${p.name})` : ''}`,
      `Дата: ${d}`,
      `Гости: взрослых — ${bk.ad}${bk.ch ? `, детей — ${bk.ch}` : ''}${bk.inf ? `, ${t.cat === 'show' ? 'детей до 100 см' : 'младенцев'} — ${bk.inf}` : ''}`,
      `Сумма по прайсу: ${fmt(total)} ฿`,
      bk.hotel && `Отель: ${bk.hotel}`,
      bk.name && `Имя: ${bk.name}`,
      bk.contact && `Контакт: ${bk.contact}`,
      bk.comment && `Комментарий: ${bk.comment}`,
    ].filter(Boolean).join('\n');
  }
  async function send(via) {
    keep();
    if (!bk.date) return toast('Выберите дату');
    if (!bk.hotel) { $('#bHotel').focus(); return toast('Укажите отель или район — от этого зависит время выезда'); }
    const text = leadText();
    if (via === 'wa') { openLink(`https://wa.me/${CONTACTS.phoneRaw}?text=${encodeURIComponent(text)}`); return done(false); }
    if (via === 'tg') {
      await copy(text);
      toast('Текст заявки скопирован — вставьте его в чат с менеджером');
      setTimeout(() => openLink(`https://t.me/${CONTACTS.manager}`), 900);
      return done(false);
    }
    const btn = $('#sendApi'); btn.disabled = true; btn.textContent = 'Отправляем…';
    try {
      const r = await fetch(CFG.api.replace(/\/$/, '') + '/api/lead', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Init-Data': tg?.initData || '' },
        body: JSON.stringify({ text, tour: bk.t.id }),
      });
      if (!r.ok) throw new Error();
      done(true);
    } catch {
      btn.disabled = false; btn.textContent = 'Отправить заявку';
      toast('Не получилось отправить. Нажмите «Telegram» или «WhatsApp» ниже');
    }
  }
  function done(sent) {
    ok();
    if (sent) {
      $('#sheetBody').innerHTML = `<div style="text-align:center;padding:20px 0 6px"><div style="font-size:54px">🌴</div><h2 style="margin:8px 0">Заявка отправлена!</h2>
        <p class="muted">Менеджер скоро напишет вам${bk.contact ? ` (${esc(bk.contact)})` : ''}, подтвердит места и пришлёт время выезда.</p>
        <button class="btn red wide" id="okClose">Отлично</button></div>`;
      $('#okClose').addEventListener('click', closeSheet);
    }
  }
  function closeSheet() { $('#sheet').hidden = true; document.body.style.overflow = ''; syncChrome(); }
  $('#sheet').addEventListener('click', (e) => { if (e.target.dataset.close !== undefined) closeSheet(); });

  /* ---------- ИИ-гид ---------- */
  const chat = { msgs: [], history: [], busy: false, pending: null };
  const GREETING = {
    role: 'bot',
    text: 'Привет! Я ИИ-гид «Смело в Тай» 🌴\nРасскажите, как вы любите отдыхать: с кем едете, что хочется увидеть, есть ли ограничения по дороге, бюджету или дате. Я сравню все 8 программ и подберу лучшие.',
    quick: ['Вдвоём, хочу море и снорклинг', 'С детьми, недалеко', 'Слоны и джунгли', 'Без толп туристов', 'Шоу вечером'],
  };
  function aiHtml() {
    return `<section class="screen chat">
      <div class="chat-h"><span class="bot-ava">✨</span><div><b>ИИ-гид</b><span>подбирает экскурсии · ${A.remote ? 'Claude' : 'онлайн'}</span></div><button class="reset" id="aiReset">Заново</button></div>
      <div class="msgs" id="msgs"></div>
      <form class="composer" id="composer"><textarea id="aiInput" rows="1" placeholder="Напишите пожелания…"></textarea><button id="aiSend" aria-label="Отправить">${I.send}</button></form>
    </section>`;
  }
  after.ai = () => {
    drawMsgs();
    const ta = $('#aiInput');
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(110, ta.scrollHeight) + 'px'; });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#composer').requestSubmit(); } });
    $('#composer').addEventListener('submit', (e) => { e.preventDefault(); const v = ta.value.trim(); if (!v) return; ta.value = ''; ta.style.height = 'auto'; sendAI(v); });
    $('#aiReset').addEventListener('click', () => { chat.msgs = []; chat.history = []; A.reset(); haptic(); drawMsgs(); });
    $('#msgs').addEventListener('click', (e) => {
      const q = e.target.closest('[data-q]'); if (q && !chat.busy) { haptic(); sendAI(q.dataset.q); }
    });
    if (chat.pending) { const p = chat.pending; chat.pending = null; sendAI(p); }
  };
  function drawMsgs() {
    const el = $('#msgs'); if (!el) return;
    const all = chat.msgs.length ? chat.msgs : [GREETING];
    const lastBot = all.map((m) => m.role).lastIndexOf('bot');
    el.innerHTML = all.map((m, i) => msgHtml(m, i === lastBot && !chat.busy)).join('') + (chat.busy ? '<div class="msg bot typing"><i></i><i></i><i></i></div>' : '');
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  }
  function fmtBot(s) { return esc(s).replace(/&lt;b&gt;(.*?)&lt;\/b&gt;/g, '<b>$1</b>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
  function msgHtml(m, last) {
    if (m.role === 'me') return `<div class="msg me">${esc(m.text)}</div>`;
    let h = `<div class="msg bot">${fmtBot(m.text)}${(m.warn || []).map((w) => `<span class="w">⚠️ ${esc(w)}</span>`).join('')}</div>`;
    if (m.recs?.length) h += `<div class="recs">${m.recs.map((r, i) => recHtml(r, i)).join('')}</div>`;
    if (m.after) h += `<div class="msg bot">${fmtBot(m.after)}</div>`;
    if (last && m.quick?.length) h += `<div class="quick">${m.quick.map((q) => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`;
    return h;
  }
  function recHtml(r, i) {
    const t = r.t;
    return `<button class="rec" data-open="${t.id}"><img src="${t.cover}" alt="" loading="lazy"><div class="b">
      ${r.pct ? `<span class="match">${i === 0 ? 'Лучший выбор · ' : ''}${r.pct}% совпадение</span>` : ''}
      <h4>${esc(t.title)}</h4><div class="m"><span>${t.rating ? `★ ${t.rating.toFixed(1)} · ` : ''}${A.dayList(t)}</span><b>${priceFrom(t)}</b></div>
      ${r.why?.length ? `<ul>${r.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      ${r.warn?.length ? `<ul>${r.warn.map((w) => `<li style="color:var(--red)">${esc(cap(w))}</li>`).join('')}</ul>` : ''}
    </div></button>`;
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  async function sendAI(text) {
    if (chat.busy) return;
    chat.msgs.push({ role: 'me', text });
    chat.history.push({ role: 'user', content: text });
    chat.busy = true; drawMsgs();
    const started = Date.now();
    let res;
    try { res = await A.reply(text, chat.history); } catch { res = { text: 'Что-то пошло не так. Попробуйте ещё раз или напишите менеджеру.', recs: [] }; }
    const wait = Math.max(0, 650 - (Date.now() - started));
    await new Promise((r) => setTimeout(r, wait));
    chat.busy = false;
    chat.msgs.push({ role: 'bot', ...res });
    const recNames = (res.recs || []).map((r) => r.t.title).join(', ');
    chat.history.push({ role: 'assistant', content: res.text + (recNames ? `\n[Показаны карточки: ${recNames}]` : '') + (res.after ? '\n' + res.after : '') });
    ok(); drawMsgs();
  }
  function askAI(text) {
    chat.pending = text;
    if (cur === 'ai' && !stack.length) { chat.pending = null; return sendAI(text); }
    try { tg?.HapticFeedback?.selectionChanged(); } catch {}
    show('ai');
  }

  /* ---------- Избранное ---------- */
  function favHtml() {
    const list = tours.filter((t) => favs.has(t.id));
    return `<section class="screen"><div class="page-h"><h1>Избранное</h1><p>${list.length ? 'Ваш список на отпуск' : 'Сохраняйте экскурсии сердечком'}</p></div>
      ${list.length ? `<div class="list">${list.map(card).join('')}</div>
        <div class="sec pad"><div class="contact-card" style="margin:0"><h3>Собрать программу на отпуск?</h3><p>Отправьте список менеджеру — он поможет выбрать даты.</p>
        <div class="btn-row"><button class="btn tg" id="favSend">${I.tg} Отправить список</button></div></div></div>`
        : `<div class="empty"><b>🤍</b>Пока пусто. Откройте экскурсию и нажмите на сердечко — или попросите ИИ-гида подобрать.<br><br><button class="btn red" id="favAi">✨ Подобрать с ИИ-гидом</button></div>`}
    </section>`;
  }
  after.fav = () => {
    $('#favAi')?.addEventListener('click', () => show('ai'));
    $('#favSend')?.addEventListener('click', async () => {
      const list = tours.filter((t) => favs.has(t.id));
      const text = 'Здравствуйте! Хочу забронировать экскурсии:\n' + list.map((t) => `• ${t.title} — ${priceFrom(t)}`).join('\n') + '\nПодскажите, пожалуйста, по датам.';
      await copy(text); toast('Список скопирован — вставьте его в чат с менеджером');
      setTimeout(() => openLink(`https://t.me/${CONTACTS.manager}`), 900);
    });
  };

  /* ---------- Инфо ---------- */
  function infoHtml() {
    return `<section class="screen"><div class="page-h"><h1>Информация</h1><p>Контакты, правила и полезное перед поездкой</p></div>
      <div class="links">
        <a class="lnk" href="https://t.me/${CONTACTS.manager}"><i style="background:#2aabee">✈️</i><span>Менеджер<small>бронирование</small></span></a>
        <a class="lnk" href="${CONTACTS.whatsapp}"><i style="background:#25d366">💬</i><span>WhatsApp<small>${CONTACTS.phone}</small></span></a>
        <a class="lnk" href="${CONTACTS.chat}"><i style="background:#13263a">👥</i><span>Пхукет Чат<small>общение туристов</small></span></a>
        <a class="lnk" href="${CONTACTS.blog}"><i style="background:#0fa3a3">📝</i><span>Блог<small>в Telegram</small></span></a>
        <a class="lnk" href="${CONTACTS.youtube}"><i style="background:#ff0033">▶️</i><span>YouTube<small>обзоры экскурсий</small></span></a>
        <a class="lnk" href="${CONTACTS.instagram}"><i style="background:linear-gradient(135deg,#f9a825,#e91e63,#7b1fa2)">📸</i><span>Instagram<small>@smelovtai</small></span></a>
      </div>
      <div class="sec"><div class="sec-h"><h2>Правила и условия</h2></div><div class="box">
        ${RULES.map((r, i) => `<details ${i ? '' : 'open'}><summary>${esc(r.title)}</summary><ul class="ck dot">${r.items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>`).join('')}
      </div></div>
      <div class="sec pad"><a class="btn wide" href="tel:+${CONTACTS.phoneRaw}">${I.phone} Позвонить ${CONTACTS.phone}</a></div>
      <div class="foot">© 2022–2026 Смело в Тай<br><a href="${CONTACTS.site}">smelovtai.ru</a></div>
    </section>`;
  }

  /* ---------- Утилиты ---------- */
  let toastT;
  function toast(s) { const el = $('#toast'); el.textContent = s; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 2600); }
  async function copy(s) {
    try { await navigator.clipboard.writeText(s); return true; } catch {}
    const ta = document.createElement('textarea'); ta.value = s; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch {} ta.remove(); return true;
  }

  /* ---------- Старт ---------- */
  const start = tg?.initDataUnsafe?.start_param || new URLSearchParams(location.search).get('startapp') || location.hash.slice(1);
  show(['ai', 'catalog', 'fav', 'info'].includes(start) ? start : 'home');
  if (start && start.startsWith('t_') && byId[start.slice(2)]) openTour(start.slice(2));
})();
