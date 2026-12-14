// ИИ-гид «Смело в Тай».
// Два режима:
//  1) CONFIG.api задан → вопрос уходит на сервер (Claude), ответ — текст + id подходящих туров;
//  2) иначе (или если сервер недоступен) — встроенный подборщик: понимает свободный текст,
//     запоминает пожелания из разговора, считает совпадение с каждой экскурсией и объясняет выбор.
window.Assistant = (() => {
  const { tours, CONTACTS } = window.DATA;
  const byId = Object.fromEntries(tours.map((t) => [t.id, t]));
  const DAY_NAMES = ['воскресенье', 'понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу'];
  const minPrice = (t) => Math.min(...t.programs.map((p) => p.adult));
  const runsOn = (t, d) => t.programs.some((p) => p.days.includes(d));
  const fmt = (n) => n.toLocaleString('ru-RU').replace(/ /g, ' ');

  /* ---------- Профиль путешественника, копится за разговор ---------- */
  let P;
  const reset = () => { P = { interests: new Set(), who: null, kids: false, kidAges: [], infant: false, pregnant: false, senior: false, seasick: false, noLong: false, noEarly: false, budget: null, day: null }; };
  reset();

  const INTERESTS = [
    ['sea', /(мор[еяю]|морск|остров|пляж|купат|купан|лагун|бухт|катер|лодк)/, 'море и острова'],
    ['snorkel', /(снорк|маск[аиу]|рыб|риф|коралл|подводн|дайв|нырн|черепах)/, 'снорклинг и подводный мир'],
    ['elephants', /(слон)/, 'слоны'],
    ['nature', /(природ|джунгл|водопад|тропическ|лес[аеу]?\b|зелен)/, 'природа и джунгли'],
    ['viewpoint', /(смотров|панорам|вид[ыа]? |видов|с высоты)/, 'смотровые площадки'],
    ['photo', /(фото|инст|красив|сним[ау]|кадр)/, 'красивые фото'],
    ['movie', /(фильм|бонд|каприо|«пляж»|механик|аватар|кино)/, 'места из фильмов'],
    ['party', /(весел|весёл|тусов|компани|ром\b|вечеринк|драйв|молод|душевн)/, 'весёлая атмосфера'],
    ['noCrowd', /(толп|без людей|мало людей|уедин|первыми|раньше всех|тихо)/, 'без толп туристов'],
    ['culture', /(культур|истори|храм|традиц|будд|местн.*жизн)/, 'культура и история'],
    ['show', /(шоу|представлен|театр|спектакл|вечерн.*программ)/, 'шоу'],
    ['relax', /(отдохн|релакс|спокойн|расслаб|полежать|лениво|не напряж|лёгк|легк)/, 'спокойный отдых'],
    ['food', /(морепродукт|вкусн|обед|кухн|поесть|(?<![а-я])еда(?![а-я])|ужин)/, 'вкусная еда'],
    ['canoe', /(каноэ|каяк|пещер)/, 'каноэ и пещеры'],
    ['monkeys', /(обезьян)/, 'обезьяны'],
    ['waterFun', /(парашют|банан|таблетк|водн.*развлеч|аттракцион)/, 'водные развлечения'],
    ['rafting', /(сплав|плот)/, 'сплав на плотах'],
  ];

  const DAYS_RE = [[1, /понедельн/], [2, /вторн/], [3, /сред[ау]?\b/], [4, /четверг/], [5, /пятниц/], [6, /суббот/], [0, /воскрес/]];

  function parse(raw) {
    const s = ' ' + raw.toLowerCase().replace(/ё/g, 'е') + ' ';
    let hits = 0;
    for (const [k, re] of INTERESTS) if (re.test(s)) { P.interests.add(k); hits++; }
    if (/(ребен|ребят|(?<![а-я])дет(и|ей|ям|ьми|ск|ками)|(?<![а-я])сын|(?<![а-я])доч|малыш|школьн)/.test(s)) { P.kids = true; P.who = P.who || 'family'; hits++; }
    if (/(лет|год)/.test(s)) for (const m of s.matchAll(/(?<![\d])(\d{1,2})(?![\d])/g)) { const a = +m[1]; if (a < 18) P.kidAges.push(a); }
    if (/(младен|грудн|до года|годовал|новорожд)/.test(s)) { P.infant = true; P.kids = true; hits++; }
    if (/беремен/.test(s)) { P.pregnant = true; hits++; }
    if (/(пожил|бабушк|дедушк|пенсион|старше 70|за 70|7\d лет)/.test(s)) { P.senior = true; hits++; }
    if (/(укачива|морск\w* болезн|боюсь мор|не переношу.*(катер|лодк|волн)|без катер|без мор|не хочу.*мор|не люблю мор)/.test(s)) { P.seasick = true; P.interests.delete('sea'); P.interests.delete('snorkel'); hits++; }
    if (/(недалеко|близко|без долгой|недолг|коротк|полдня|пол дня|не хочу долго|мало времени|не далеко|рядом с пхукет|без дальн)/.test(s)) { P.noLong = true; hits++; }
    if (/(выспат|не рано|поспать|без ранн|поздно вста|не люблю рано|ранний подъем не)/.test(s)) { P.noEarly = true; hits++; }
    if (/(вечер)/.test(s) && !/весел/.test(s)) { P.interests.add('show'); }
    if (/(вдвоем|с женой|с мужем|\bпар[аой]\b|романт|с девушк|с парнем|медов)/.test(s)) { P.who = 'couple'; hits++; }
    if (/(друз|компани[яей]|толпой своих)/.test(s)) { P.who = P.who === 'family' ? 'family' : 'friends'; hits++; }
    if (/(\bодин\b|\bодна\b|в одиночку|соло)/.test(s)) { P.who = 'solo'; hits++; }
    const bm = s.match(/(?:до|не дороже|максимум|бюджет[а-я]*)\s*(\d[\d\s]{2,5})/) || s.match(/(\d[\d\s]{2,5})\s*(?:бат|฿|thb)/);
    if (bm) { P.budget = parseInt(bm[1].replace(/\s/g, ''), 10); hits++; }
    else if (/(дешев|бюджетн|недорог|эконом|подешевле|не дорог)/.test(s)) { P.budget = 1600; hits++; }
    if (/(нет, вс[её] ок|без ограничен|ограничений нет|не важно)/.test(s)) { P.noLimits = true; hits++; }
    for (const [d, re] of DAYS_RE) if (re.test(s)) { P.day = d; hits++; }
    if (/послезавтра/.test(s)) { P.day = (new Date().getDay() + 2) % 7; hits++; }
    else if (/завтра/.test(s)) { P.day = (new Date().getDay() + 1) % 7; hits++; }
    else if (/сегодня/.test(s)) { P.day = new Date().getDay(); hits++; }
    return hits;
  }

  /* ---------- Подсчёт совпадения ---------- */
  const isSea = (t) => t.cat === 'sea';
  function score(t) {
    let sc = 0; const why = []; const warn = [];
    const tg = t.tags;
    for (const k of P.interests) {
      const w = tg[k] || 0;
      if (w) { sc += w * 2; const lbl = INTERESTS.find((x) => x[0] === k)?.[2]; if (lbl && w >= 2) why.push(cap(lbl)); }
    }
    if (!P.interests.size) sc += (t.author ? 3 : 0) + (t.reviews > 50 ? 2 : 0);
    else if (![...P.interests].some((k) => tg[k])) sc -= 5;
    if (P.kids) { sc += (tg.kids || 0) * 2; if (tg.kids >= 2) why.push('Подходит детям'); }
    if (P.who === 'friends' || P.who === 'couple') sc += (tg.party || 0) + (tg.noCrowd || 0);
    if (P.who === 'couple') sc += (tg.photo || 0);
    if (P.noLong) { sc += (tg.short || 0) * 3 - (tg.longRoad || 0) * 3; if (tg.short) why.push('Без долгой дороги'); }
    if (P.noEarly) { sc += (tg.noEarly || 0) * 2 - (tg.early || 0) * 2; if (tg.noEarly) why.push('Не нужно рано вставать'); }
    if (P.seasick) { sc -= (tg.boat || 0) * 3 + (tg.seasick || 0) * 3; if (!isSea(t)) why.push('Без морских переездов'); }
    if (P.budget) {
      const mp = minPrice(t);
      if (mp <= P.budget) { sc += 3; why.push(`Укладывается в бюджет — от ${fmt(mp)} ฿`); } else sc -= 6 + (mp - P.budget) / 300;
    }
    if (P.day != null) {
      if (runsOn(t, P.day)) { sc += 2; why.push(`Есть выезд в ${DAY_NAMES[P.day]}`); } else { sc -= 12; warn.push(`в ${DAY_NAMES[P.day]} не проводится`); }
    }
    if (P.pregnant && isSea(t)) { sc -= 30; warn.push('на морские экскурсии беременных не берут'); }
    if (P.infant && (t.id === 'similan' || t.id === 'phiphi')) { sc -= 20; warn.push('детям до 1 года нельзя'); }
    if (P.senior && isSea(t)) { sc -= 4; warn.push('туристам старше 70 лет морские групповые экскурсии не рекомендуются'); }
    if (t.author && why.length < 3) why.push('Авторская программа «Смело в Тай»');
    if (t.reviews >= 60 && why.length < 3) why.push(`Рейтинг 5.0, ${plural(t.reviews, 'отзыв', 'отзыва', 'отзывов')}`);
    return { t, sc, why: [...new Set(why)].slice(0, 3), warn };
  }
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return `${n} ${m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c}`; };
  const cap = (s) => s[0].toUpperCase() + s.slice(1);

  function rank() {
    const r = tours.map(score).sort((a, b) => b.sc - a.sc);
    const top = r[0].sc;
    const span = Math.max(1, top - r[r.length - 1].sc);
    return r.map((x) => ({ ...x, pct: Math.round(72 + 26 * (x.sc - r[r.length - 1].sc) / span) }));
  }

  /* ---------- Частые вопросы (ответы — по правилам с сайта) ---------- */
  const FAQ = [
    [/(отмен|верну|возврат|перенест|перенос|не смогу поехать|заболе)/,
      'Перенос и отмена по правилам «Смело в Тай»:\n• бесплатный перенос даты — не позднее чем за 24 часа до начала;\n• отмена раньше чем за 24 часа — удерживается 500 бат с человека;\n• отказ менее чем за 24 часа и неявка — оплата не возвращается;\n• при неявке по болезни возврат возможен только со справкой из госпиталя до 16:00 в день экскурсии.\nПри шторме, когда морская полиция запрещает выход в море, деньги возвращают или переносят дату.'],
    [/(что взять|что брать|с собой|какие вещи|одежд)/,
      'На морские экскурсии возьмите: фото или копию паспорта, купальник, полотенце, сменную сухую одежду, крем SPF 50, головной убор, обувь, которую не жалко намочить, водонепроницаемый чехол для телефона и немного наличных.\nНа наземные — то же плюс удобную обувь и одежду, закрывающую колени и плечи (для храмов). На Симиланах на островах разрешены только коралловые тапочки.'],
    [/(дожд|шторм|погод|сезон|волн)/,
      'Дождь — не причина отменять экскурсию. Программа может меняться из-за погоды, приливов и отливов. При штормовом предупреждении морская полиция запрещает выход малых судов — тогда деньги возвращают или переносят тур.\nСимиланские острова закрыты с 15 мая по 15 октября. В низкий сезон возьмите дождевик.'],
    [/(трансфер|заберут|забирают|из отел|откуда забира|в отел)/,
      'Во все экскурсии входит трансфер от отеля и обратно. Из удалённых районов Пхукета нужна доплата — её подскажет менеджер. Время выезда зависит от района, накануне вечером менеджер пришлёт точные данные.'],
    [/(оплат|заплатит|рубл|картой|предоплат|как платить)/,
      'Способ оплаты подскажет менеджер при бронировании. Оставьте заявку прямо здесь — менеджер ответит и пришлёт детали.'],
    [/(возраст|со скольки|детск(ий|ая) (билет|цен)|до скольки лет|младенц)/,
      'Возрастные категории:\n• Джунгли зовут, Кхао Лак, Пхи-Пхи: взрослый — 9+, детский — 4–8 лет;\n• Симиланы, Пхи-Пхи от рассвета до заката, Звёздные острова, Корал + Рача: взрослый — 11+, детский — 4–10 лет;\n• младенцы — 0–3 года. На Симиланы и Пхи-Пхи нельзя детям до 1 года.\n• На шоу Сиам Нирамит дети ростом до 100 см — бесплатно.'],
    [/(менеджер|связат|телефон|позвонит|написать вам|контакт|whatsapp|ватсап|вотсап)/,
      `Менеджер: Telegram @${CONTACTS.manager}, WhatsApp и телефон ${CONTACTS.phone}. Или нажмите «Забронировать» на странице экскурсии — заявка уйдёт с выбранной датой и количеством людей.`],
  ];

  const COMPARE = [
    [/сравн\w*.*пхи|(пхи.?пхи).*(рассвет|заката|авторск|полный)|(рассвет|заката).*(пхи.?пхи|обычн|стандарт)|чем отлича.*пхи|разниц.*пхи/,
      'Обе программы — на архипелаг Пхи-Пхи с Майя Бэй, лагуной Пиле и пляжем Бамбу. Разница:\n• «Острова Пхи-Пхи» — классическая групповая поездка, от 2 300 ฿, ежедневно.\n• «Пхи-Пхи от рассвета до заката» — авторская программа, от 2 900 ฿, по ср, пт и сб: в Майя Бэй приезжают раньше всех, без толпы, есть подъём на смотровую Phi-Phi ViewPoint, дольше отдых на Бамбу, ром включён. У неё 222 отзыва с оценкой 5.0.',
      ['sunrise', 'phiphi']],
    [/(джунгл).*(кхао|као лак)|(кхао|као лак).*(джунгл)|какие.*слон/,
      'Слоны есть в двух наземных программах:\n• «Джунгли зовут» (авторская, от 2 600 ฿, пн–сб): смотровая Самет-Нангши, лодки и пещеры, обед из морепродуктов в плавучей деревне, купание со слонами, сплав.\n• «Кхао Лак + Слоновье СПА» (от 1 500 ฿, ежедневно): храм обезьян, водопад, купание и катание на слонах, сплав, мост Сарасин.',
      ['jungle', 'khaolak']],
  ];

  function summaryOfProfile() {
    const bits = [];
    const ages = [...new Set(P.kidAges)];
    if (P.who === 'family' || P.kids) bits.push(ages.length ? `с детьми (${ages.join(', ')} лет)` : 'с детьми');
    else if (P.who === 'couple') bits.push('вдвоём');
    else if (P.who === 'friends') bits.push('компанией');
    else if (P.who === 'solo') bits.push('в одиночку');
    const ints = [...P.interests].map((k) => INTERESTS.find((x) => x[0] === k)?.[2]).filter(Boolean);
    if (ints.length) bits.push('хочется: ' + ints.slice(0, 4).join(', '));
    if (P.noLong) bits.push('без долгой дороги');
    if (P.noEarly) bits.push('без раннего подъёма');
    if (P.seasick) bits.push('без морских переездов');
    if (P.budget) bits.push(`бюджет до ${fmt(P.budget)} ฿ на взрослого`);
    if (P.day != null) bits.push(`в ${DAY_NAMES[P.day]}`);
    return bits;
  }

  function nextQuestion() {
    if (!P.who && !P.kids) return { text: 'С кем едете?', quick: ['Вдвоём', 'С детьми', 'Компанией друзей', 'Один / одна'] };
    if (!P.interests.size) return { text: 'Что хочется больше всего? Можно выбрать несколько.', quick: ['Море и острова', 'Снорклинг', 'Слоны и джунгли', 'Без толп', 'Весёлая компания', 'Шоу вечером'] };
    if (!P.noLimits && !P.noLong && !P.noEarly && !P.seasick && !P.budget && P.day == null) return { text: 'Есть ограничения?', quick: ['Без долгой дороги', 'Подешевле', 'Укачивает в море', 'Едем завтра', 'Нет, всё ок'] };
    return { text: '', quick: ['Сравнить Пхи-Пхи', 'Что взять с собой?', 'Условия отмены', 'Связаться с менеджером'] };
  }

  /* ---------- Локальный ответ ---------- */
  function localReply(text) {
    const s = text.toLowerCase().replace(/ё/g, 'е');
    for (const [re, ans, ids] of COMPARE) if (re.test(s)) return { text: ans, recs: ids.map((id) => ({ t: byId[id], why: [], warn: [] })), quick: nextQuestion().quick };
    const hits = parse(text);
    // Вопрос про конкретную экскурсию по названию
    const named = tours.filter((t) => nameRe(t).test(s));
    if (named.length === 1 && (hits === 0 || /(расскаж|про |что за|подробн|кому подойд|стоит ли)/.test(s))) {
      const t = named[0];
      const days = dayList(t);
      const ages = t.cat === 'show' ? 'дети ростом до 100 см — бесплатно' : `взрослый билет ${t.ages.adult}, детский ${t.ages.child}, младенцы ${t.ages.infant}`;
      return {
        text: `<b>${t.title}</b> — ${t.short}\n\nЦена: от ${fmt(minPrice(t))} ฿ за взрослого. Выезды: ${days}. Время: ${t.time}.\nВозраст: ${ages}.` + (t.warning ? `\n\nВажно: ${t.warning}` : '') + (t.season ? `\n${t.season}.` : ''),
        recs: [{ t, why: t.highlights.slice(0, 3), warn: [] }],
        quick: ['Что взять с собой?', 'Условия отмены', 'Подобрать похожее'],
      };
    }
    for (const [re, ans] of FAQ) if (re.test(s) && hits === 0) return { text: ans, recs: [], quick: nextQuestion().quick };
    if (/подобрать похож/.test(s) && !P.interests.size) P.interests.add('sea');
    if (hits === 0 && !hasProfile() && !/(подбер|посовет|куда|что выбрать|рекоменд|подобрать|предлож|хочу|интерес|самое)/.test(s)) {
      const faq = FAQ.find(([re]) => re.test(s));
      if (faq) return { text: faq[1], recs: [], quick: nextQuestion().quick };
      return {
        text: 'Расскажите, как вы любите отдыхать — с кем едете, что хочется (море, слоны, снорклинг, шоу), есть ли ограничения по дороге, бюджету или дате. Я подберу экскурсии и объясню выбор.',
        recs: [], quick: ['Вдвоём на море', 'С детьми, недалеко', 'Слоны и джунгли', 'Самое красивое'],
      };
    }
    if (/самое красив|лучшее|топ|хит/.test(s)) { P.interests.add('photo'); P.interests.add('islands'); }
    const ranked = rank();
    const top = ranked[0].sc;
    const good = ranked.filter((x) => x.sc > 0 && x.sc >= top * 0.45).slice(0, 3);
    const list = good.length ? good : ranked.slice(0, 2);
    const prof = summaryOfProfile();
    let msg = prof.length ? `Понял: ${prof.join('; ')}.\n\n` : '';
    msg += list.length > 1 ? 'Вот что подойдёт лучше всего:' : 'Лучший вариант:';
    const globalWarn = [];
    if (P.pregnant) globalWarn.push('Беременных не берут на групповые морские экскурсии. Наземные программы и шоу лучше заранее согласовать с менеджером.');
    if (P.senior) globalWarn.push('Туристам старше 70 лет групповые морские экскурсии не рекомендуются.');
    if (P.seasick) globalWarn.push('Если укачивает, лучше выбрать наземную программу или короткие острова Корал + Рача.');
    const nq = nextQuestion();
    return { text: msg, warn: globalWarn, recs: list, quick: nq.quick, after: nq.text };
  }

  const hasProfile = () => !!(P.who || P.kids || P.interests.size || P.noLong || P.noEarly || P.seasick || P.budget || P.day != null);
  function nameRe(t) {
    const m = { jungle: /джунгли зовут/, sunrise: /(рассвет|заката)/, stars: /(звездн|звёздн)/, similan: /симилан/, phiphi: /пхи.?пхи/, coral: /(корал|рач[аеиу])/, khaolak: /(кхао|као лак)/, siam: /(сиам|нирамит)/ };
    return m[t.id];
  }
  function dayList(t) {
    const all = new Set(t.programs.flatMap((p) => p.days));
    if (all.size === 7) return 'ежедневно';
    return [1, 2, 3, 4, 5, 6, 0].filter((d) => all.has(d)).map((d) => ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][d]).join(', ');
  }

  /* ---------- Сервер с Claude ---------- */
  async function remoteReply(history) {
    const url = (window.CONFIG.api || '').replace(/\/$/, '') + '/api/chat';
    const r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Init-Data': window.Telegram?.WebApp?.initData || '' },
      body: JSON.stringify({ messages: history.slice(-16) }),
    });
    if (!r.ok) throw new Error('ai ' + r.status);
    const j = await r.json();
    const recs = (j.tours || []).map((x) => ({ t: byId[x.id], why: x.why || [], warn: [] })).filter((x) => x.t);
    return { text: j.reply || '', recs, quick: j.quick && j.quick.length ? j.quick : nextQuestion().quick, remote: true };
  }

  async function reply(text, history) {
    parse(text); // профиль копим и в режиме сервера — для подсказок
    if (window.CONFIG.api) {
      try { return await remoteReply(history); } catch (e) { console.warn('AI server unavailable, local mode', e); }
    }
    reset(); for (const h of history) if (h.role === 'user') parse(h.content);
    return localReply(text);
  }

  return { reply, reset, plural, minPrice, runsOn, dayList, fmt, get remote() { return !!window.CONFIG.api; } };
})();
