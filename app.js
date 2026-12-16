/* 医学微生物学学习工作台 · 交互层 */
(function () {
  const DATA = window.MM;
  const KEY = 'mm-workbench-v1';
  const DAY = 86400000;
  const INTERVALS = [0, DAY, 3 * DAY, 7 * DAY, 15 * DAY, 30 * DAY]; // level 0..5

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ── 状态 ─────────────────────────────── */
  const defaultState = () => ({
    cards: {},          // id -> { level, due, seen }
    quiz: { total: 0, right: 0 },
    wrong: [],          // { q, o, a, e, chosen, ts }
    checkins: [],       // ['YYYY-MM-DD', ...] 打卡日期
    lastVisit: 0
  });

  let state = defaultState();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = Object.assign(defaultState(), JSON.parse(raw));
  } catch (e) { /* 损坏就用默认值 */ }

  /* 打卡：本地日期键（不用 toISOString，避免时区偏移） */
  const dayKey = (d) => {
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  };
  const keyMinus = (key, n) => {
    const d = new Date(key + 'T00:00:00');
    d.setDate(d.getDate() - n);
    return dayKey(d);
  };
  const todayKey = () => dayKey(new Date());

  /* 首次使用（或旧版本数据没有打卡字段）时，预置最近三天 */
  let seededCheckins = false;
  if (!Array.isArray(state.checkins) || state.checkins.length === 0) {
    const t = todayKey();
    state.checkins = [keyMinus(t, 2), keyMinus(t, 1), t];
    seededCheckins = true;
  }

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('保存失败：浏览器存储被禁用'); }
  };

  if (seededCheckins) save();

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 1800);
  }

  /* ── 视图切换 ─────────────────────────── */
  const views = ['overview', 'lookup', 'tables', 'cards', 'quiz', 'wrong'];
  function show(name) {
    views.forEach((v) => {
      $('#view-' + v).classList.toggle('on', v === name);
      $('.nav [data-view="' + v + '"]').classList.toggle('on', v === name);
    });
    if (name === 'overview') renderOverview();
    if (name === 'cards') renderCard();
    if (name === 'wrong') renderWrong();
    try { history.replaceState(null, '', '#' + name); } catch (e) { /* file:// 下个别浏览器禁止，忽略 */ }
  }
  $$('.nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

  /* ── 总览 ─────────────────────────────── */
  function masteredCount() {
    return Object.values(state.cards).filter((c) => c.level >= 3).length;
  }
  function dueCount() {
    const now = Date.now();
    return Object.entries(state.cards).filter(([, c]) => c.due <= now).length;
  }

  /* ── 打卡 ─────────────────────────────── */
  function streakInfo() {
    const set = new Set(state.checkins);
    const today = todayKey();
    const checkedToday = set.has(today);
    let cursor = checkedToday ? today : keyMinus(today, 1);
    let n = 0;
    while (set.has(cursor)) {
      n++;
      cursor = keyMinus(cursor, 1);
    }
    return { n, checkedToday, today };
  }

  function renderCheckin() {
    const { n, checkedToday, today } = streakInfo();
    const set = new Set(state.checkins);

    $('#streak-num').textContent = n;
    $('#streak-hint').textContent = n === 0
      ? '还没开始，今天打个卡就是第 1 天'
      : checkedToday
        ? '连续打卡 · 今天已完成'
        : '差今天这一天，别断在这儿';

    // 最近 7 天圆点，从左到右（旧 → 今天）
    const dots = [];
    for (let i = 6; i >= 0; i--) {
      const k = keyMinus(today, i);
      const on = set.has(k);
      const cls = 'dot' + (on ? ' on' : '') + (i === 0 ? ' today' : '') + (k > today ? ' future' : '');
      const d = new Date(k + 'T00:00:00');
      dots.push(`<span class="${cls}" title="${k}">${d.getDate()}</span>`);
    }
    $('#streak-dots').innerHTML = dots.join('');

    const btn = $('#checkin-btn');
    btn.textContent = checkedToday ? '今天已打卡' : '今天打卡';
    btn.disabled = checkedToday;

    // 最近三天还缺哪几天：缺了就显示“补签”按钮
    const recent = [keyMinus(today, 2), keyMinus(today, 1), today];
    const missing = recent.filter((k) => !set.has(k));
    const fix = $('#checkin-fix');
    if (fix) {
      fix.hidden = missing.length === 0;
      fix.textContent = missing.length === 3 ? '补签三天' : `补签缺的 ${missing.length} 天`;
    }
  }

  function doFixCheckin() {
    const today = todayKey();
    const recent = [keyMinus(today, 2), keyMinus(today, 1), today];
    const set = new Set(state.checkins);
    recent.forEach((k) => set.add(k));
    state.checkins = Array.from(set).sort();
    save();
    renderCheckin();
    toast(`已补签，连续打卡 ${streakInfo().n} 天`);
  }

  function doCheckin() {
    const today = todayKey();
    if (!state.checkins.includes(today)) {
      state.checkins.push(today);
      state.checkins.sort();
      save();
    }
    renderCheckin();
    toast(`打卡成功，已连续 ${streakInfo().n} 天`);
  }

  function renderOverview() {
    const total = DATA.organisms.length;
    const seen = Object.keys(state.cards).length;
    const mastered = masteredCount();
    const due = dueCount();
    const acc = state.quiz.total ? Math.round((state.quiz.right / state.quiz.total) * 100) : 0;

    $('#stat-total').textContent = total;
    $('#stat-seen').textContent = seen;
    $('#stat-mastered').textContent = mastered;
    $('#stat-due').textContent = due;
    $('#stat-acc').textContent = state.quiz.total ? acc + '%' : '—';
    $('#bar-mastered').style.width = (mastered / total * 100).toFixed(1) + '%';
    $('#bar-seen').style.width = (seen / total * 100).toFixed(1) + '%';

    // 分类分布
    const byCat = {};
    DATA.organisms.forEach((o) => { byCat[o.cat] = (byCat[o.cat] || 0) + 1; });
    const rows = Object.entries(byCat)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td><td>${Math.round(v / total * 100)}%</td></tr>`)
      .join('');
    $('#cat-table tbody').innerHTML = rows;

    // 最近错题
    const recent = state.wrong.slice(-3).reverse();
    $('#recent-wrong').innerHTML = recent.length
      ? recent.map((w) => `<div class="wrong-item"><div class="q">${esc(w.q)}</div>
          <div class="m">你选了：${esc(w.o[w.chosen])}</div>
          <div class="a">正确：${esc(w.o[w.a])}</div></div>`).join('')
      : '<div class="empty">还没有错题。去自测页做十道题试试。</div>';

    renderCheckin();
  }

  /* ── 速查 ─────────────────────────────── */
  let currentCat = '全部';
  let currentId = null;

  function categories() {
    const set = new Set(DATA.organisms.map((o) => o.cat));
    return ['全部'].concat(Array.from(set));
  }

  function renderCatOptions() {
    $('#cat-filter').innerHTML = categories()
      .map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  }

  function filtered() {
    const kw = ($('#search').value || '').trim().toLowerCase();
    return DATA.organisms.filter((o) => {
      if (currentCat !== '全部' && o.cat !== currentCat) return false;
      if (!kw) return true;
      const hay = [o.name, o.en, o.cat, o.gram, o.disease, o.culture, o.tip].join(' ').toLowerCase();
      return hay.includes(kw);
    });
  }

  function renderLookup() {
    const list = filtered();
    $('#list-count').textContent = list.length + ' / ' + DATA.organisms.length;
    $('#list').innerHTML = list.map((o) =>
      `<div class="list-item${o.id === currentId ? ' on' : ''}" data-id="${o.id}">
         <b>${esc(o.name)}</b><small>${esc(o.gram)} · ${esc(o.cat)}</small>
       </div>`).join('') || '<div class="empty">没有匹配的条目</div>';

    $$('#list .list-item').forEach((el) => el.addEventListener('click', () => {
      currentId = el.dataset.id;
      renderLookup();
    }));

    const cur = DATA.organisms.find((o) => o.id === currentId) || list[0];
    if (!cur) { $('#detail').innerHTML = '<div class="empty">换个关键词试试</div>'; return; }
    currentId = cur.id;

    const field = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
    $('#detail').innerHTML = `
      <div class="detail">
        <h3>${esc(cur.name)}</h3>
        <div class="en">${esc(cur.en || '')}</div>
        <div style="margin-top:8px"><span class="chip">${esc(cur.gram)}</span>
          <span class="chip" style="margin-left:6px">${esc(cur.cat)}</span></div>
        <dl class="dl">
          ${field('形态', cur.shape)}
          ${field('培养', cur.culture)}
          ${field('生化', cur.biochem)}
          ${field('致病物质', cur.virulence)}
          ${field('所致疾病', cur.disease)}
          ${field('治疗', cur.treat)}
        </dl>
        ${cur.tip ? `<div class="tip"><b>要点：</b>${esc(cur.tip)}</div>` : ''}
      </div>`;
  }

  $('#search').addEventListener('input', renderLookup);
  $('#cat-filter').addEventListener('change', (e) => { currentCat = e.target.value; renderLookup(); });

  /* ── 鉴别表 ───────────────────────────── */
  function renderTables() {
    $('#tables').innerHTML = DATA.tables.map((t) => `
      <div class="card" style="margin-bottom:16px">
        <p class="tbl-title">${esc(t.title)}</p>
        <div class="table-wrap"><table>
          <thead><tr>${t.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>
      </div>`).join('');
  }

  /* ── 记忆卡 ───────────────────────────── */
  let cardQueue = [];
  let cardCur = null;
  let flipped = false;

  function cardData(o) {
    const c = state.cards[o.id];
    return {
      id: o.id,
      front: `${o.name}`,
      sub: `${o.gram} · ${o.cat}`,
      back: [
        o.culture ? `培养：${o.culture}` : '',
        o.biochem ? `生化：${o.biochem}` : '',
        o.disease ? `疾病：${o.disease}` : '',
        o.tip ? `要点：${o.tip}` : ''
      ].filter(Boolean).join('\n'),
      level: c ? c.level : 0,
      due: c ? c.due : 0
    };
  }

  function buildQueue() {
    const now = Date.now();
    const all = DATA.organisms.map(cardData);
    const due = all.filter((c) => c.due <= now).sort((a, b) => a.due - b.due);
    const fresh = all.filter((c) => !state.cards[c.id]);
    const rest = all.filter((c) => c.due > now && state.cards[c.id]);
    cardQueue = due.concat(fresh.filter((c) => !due.some((d) => d.id === c.id))).concat(rest);
  }

  function renderCard() {
    if (!cardQueue.length) buildQueue();
    if (!cardQueue.length) { $('#card-area').innerHTML = '<div class="empty">全部卡片都复习完了</div>'; return; }
    cardCur = cardQueue[0];
    flipped = false;

    $('#card-front-title').textContent = cardCur.front;
    $('#card-front-sub').textContent = '说出它的培养特点 / 生化 / 致病 / 疾病';
    $('#card-back-title').textContent = cardCur.back.split('\n')[0] || '';
    $('#card-back-body').innerHTML = cardCur.back.split('\n').slice(1).map((l) => `<div>${esc(l)}</div>`).join('') || '';

    const el = $('#flash');
    el.classList.remove('flipped');
    $('#card-meta').textContent = `队列 ${cardQueue.length} 张 · 当前熟练度 Lv.${cardCur.level}`;
    $('#grade-row').style.visibility = 'hidden';
  }

  function flip() {
    flipped = !flipped;
    $('#flash').classList.toggle('flipped', flipped);
    $('#grade-row').style.visibility = flipped ? 'visible' : 'hidden';
  }

  function grade(kind) {
    if (!cardCur) return;
    const c = state.cards[cardCur.id] || { level: 0, seen: 0 };
    c.seen = (c.seen || 0) + 1;
    if (kind === 'again') { c.level = 0; c.due = Date.now() + 10 * 60000; }
    if (kind === 'hard') { c.level = Math.max(0, c.level); c.due = Date.now() + DAY; }
    if (kind === 'good') { c.level = Math.min(5, c.level + 1); c.due = Date.now() + INTERVALS[c.level]; }
    state.cards[cardCur.id] = c;
    save();
    cardQueue.shift();
    renderCard();
  }

  $('#flash').addEventListener('click', flip);
  $('#grade-row').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) grade(b.dataset.g);
  });
  $('#grade-row').addEventListener('click', (e) => e.stopPropagation());

  document.addEventListener('keydown', (e) => {
    if (!$('#view-cards').classList.contains('on')) return;
    if (e.code === 'Space') { e.preventDefault(); flip(); }
    if (flipped && ['1', '2', '3'].includes(e.key)) grade(['again', 'hard', 'good'][Number(e.key) - 1]);
  });

  /* ── 自测 ─────────────────────────────── */
  let quizSet = [];
  let quizIdx = 0;
  let quizAnswered = false;
  let sessionRight = 0;

  function shuffle(a) {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [r[i], r[j]] = [r[j], r[i]];
    }
    return r;
  }

  function startQuiz() {
    quizSet = shuffle(DATA.quiz).slice(0, 10);
    quizIdx = 0;
    sessionRight = 0;
    $('#quiz-start').style.display = 'none';
    $('#quiz-body').style.display = 'block';
    renderQuiz();
  }

  function renderQuiz() {
    quizAnswered = false;
    const q = quizSet[quizIdx];
    $('#quiz-progress').textContent = `第 ${quizIdx + 1} / ${quizSet.length} 题 · 已答对 ${sessionRight}`;
    $('#quiz-bar').style.width = (quizIdx / quizSet.length * 100) + '%';
    $('#quiz-q').textContent = q.q;
    $('#quiz-opts').innerHTML = q.o.map((t, i) =>
      `<button class="opt" data-i="${i}">${String.fromCharCode(65 + i)}. ${esc(t)}</button>`).join('');
    $('#quiz-explain').innerHTML = '';
    $$('#quiz-opts .opt').forEach((b) => b.addEventListener('click', () => answerQuiz(Number(b.dataset.i))));
  }

  function answerQuiz(i) {
    if (quizAnswered) return;
    quizAnswered = true;
    const q = quizSet[quizIdx];
    const opts = $$('#quiz-opts .opt');
    opts.forEach((b, k) => {
      b.disabled = true;
      if (k === q.a) b.classList.add('right');
      if (k === i && i !== q.a) b.classList.add('wrong');
    });
    const ok = i === q.a;
    if (ok) sessionRight++;
    state.quiz.total++;
    if (ok) state.quiz.right++;
    else {
      state.wrong.push({ q: q.q, o: q.o, a: q.a, e: q.e, chosen: i, ts: Date.now() });
      if (state.wrong.length > 200) state.wrong.shift();
    }
    save();
    $('#quiz-explain').innerHTML = `<div class="explain"><b>${ok ? '答对了' : '答错了'}。</b>${esc(q.e)}</div>
      <div style="margin-top:12px"><button class="btn" id="quiz-next">${quizIdx + 1 < quizSet.length ? '下一题' : '看结果'}</button></div>`;
    $('#quiz-next').addEventListener('click', () => {
      quizIdx++;
      if (quizIdx < quizSet.length) renderQuiz(); else endQuiz();
    });
  }

  function endQuiz() {
    $('#quiz-bar').style.width = '100%';
    const rate = Math.round(sessionRight / quizSet.length * 100);
    $('#quiz-body').innerHTML = `
      <div class="empty" style="padding:30px 0">
        <div style="font-size:44px;font-weight:700;color:var(--accent)">${rate}%</div>
        <div>这一轮 ${quizSet.length} 题，答对 ${sessionRight} 题${rate >= 80 ? '，稳。' : '，错的已经进错题本了。'}</div>
      </div>
      <div style="text-align:center"><button class="btn" id="quiz-again">再来一轮</button></div>`;
    $('#quiz-again').addEventListener('click', () => {
      $('#quiz-body').innerHTML = '';
      $('#quiz-body').style.display = 'none';
      $('#quiz-start').style.display = 'inline-block';
      renderOverview();
    });
  }

  $('#quiz-start').addEventListener('click', startQuiz);

  /* ── 错题本 ───────────────────────────── */
  function renderWrong() {
    if (!state.wrong.length) {
      $('#wrong-list').innerHTML = '<div class="empty">错题本是空的。挺好。</div>';
      return;
    }
    $('#wrong-list').innerHTML = state.wrong.slice().reverse().map((w, i) => `
      <div class="wrong-item" data-i="${state.wrong.length - 1 - i}">
        <div class="q">${esc(w.q)}</div>
        <div class="m">你选了：${esc(w.o[w.chosen])}</div>
        <div class="a">正确：${esc(w.o[w.a])}</div>
        <div class="e">${esc(w.e)}</div>
        <div style="margin-top:8px"><button class="btn ghost small" data-del="${state.wrong.length - 1 - i}">移出错题本</button></div>
      </div>`).join('');
    $$('#wrong-list [data-del]').forEach((b) => b.addEventListener('click', () => {
      state.wrong.splice(Number(b.dataset.del), 1);
      save();
      renderWrong();
      toast('已移除');
    }));
  }

  $('#wrong-clear').addEventListener('click', () => {
    if (!state.wrong.length) return;
    if (confirm('确定清空错题本？')) { state.wrong = []; save(); renderWrong(); toast('已清空'); }
  });

  /* ── 数据导入导出 ─────────────────────── */
  $('#export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'micro-workbench-progress.json';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('已导出进度');
  });

  $('#import-file').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        state = Object.assign(defaultState(), JSON.parse(String(fr.result)));
        save();
        renderOverview();
        toast('已导入');
      } catch (err) { toast('文件格式不对'); }
    };
    fr.readAsText(f);
    e.target.value = '';
  });

  /* ── 启动 ─────────────────────────────── */
  renderCatOptions();
  renderTables();
  renderLookup();
  renderOverview();
  $('#checkin-btn').addEventListener('click', doCheckin);
  const fixBtn = $('#checkin-fix');
  if (fixBtn) fixBtn.addEventListener('click', doFixCheckin);

  const initial = (location.hash || '').replace(/^#/, '');
  show(views.includes(initial) ? initial : 'overview');

  const last = state.lastVisit;
  state.lastVisit = Date.now();
  save();
  if (last && Date.now() - last > 6 * 3600 * 1000) {
    const due = dueCount();
    if (due > 0) setTimeout(() => toast(`有 ${due} 张卡到期了，去记忆卡看看`), 700);
  }

  /* ── Service Worker：离线可用、可安装 ──── */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {
        /* 注册失败不影响使用，只是没有离线缓存 */
      });
    });
  }
})();
