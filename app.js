/* 외움 — 영단어 암기 앱
   기록은 이 기기의 브라우저(localStorage)에 저장된다. */
(() => {
'use strict';

const DECKS = {
  toeic:   { name: '토익', full: '토익 단어' },
  suneung: { name: '수능', full: '수능 단어' },
  daily:   { name: '일상', full: '일상 단어' },
};
const DECK_ORDER = ['toeic', 'suneung', 'daily'];
const INTERVALS = [0, 1, 2, 4, 7, 15, 30, 60, 120];   // 상자 번호별 다음 복습까지 날짜
const MASTERED = 5;                                     // 이 상자 이상이면 '외움'
const KEY = 'oeum.v1';
const DAY = 86400000;

/* ── 단어 자료 ─────────────────────────── */
const V = self.VOCAB || { toeic: [], suneung: [], daily: [] };
const keyOf = w => w.toLowerCase();
const index = new Map();               // key -> { w, by: {deck: {p, m, rank}} }
for (const d of DECK_ORDER) {
  V[d].forEach(([w, p, m], i) => {
    const k = keyOf(w);
    if (!index.has(k)) index.set(k, { k, w, by: {} });
    index.get(k).by[d] = { p, m, rank: i + 1 };
  });
}

/* ── 저장 ─────────────────────────────── */
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / DAY);
const fresh = () => ({ v: 1, p: {}, days: {}, newDay: { d: 0, n: 0 }, settings: { decks: ['toeic', 'suneung', 'daily'], daily: 20 }, quiz: null });
let S = load();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v === 1) return Object.assign(fresh(), s);
  } catch (e) { /* 깨진 기록은 새로 시작 */ }
  return fresh();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('저장 공간이 부족해 기록을 저장하지 못했어요'); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ── 단어 상태 ─────────────────────────── */
const activeDecks = () => DECK_ORDER.filter(d => S.settings.decks.includes(d));
const status = k => { const s = S.p[k]; return !s ? 'new' : s.b >= MASTERED ? 'done' : 'learning'; };
function entryFor(k, prefer) {
  const it = index.get(k); if (!it) return null;
  const d = (prefer && it.by[prefer]) ? prefer : (activeDecks().find(x => it.by[x]) || DECK_ORDER.find(x => it.by[x]));
  return { k, w: it.w, deck: d, ...it.by[d] };
}
const newToday = () => (S.newDay.d === today() ? S.newDay.n : 0);
function dueKeys(day = today()) {
  return Object.entries(S.p).filter(([, s]) => s.d <= day).sort((a, b) => a[1].d - b[1].d || b[1].l - a[1].l).map(([k]) => k);
}
function newCandidates(limit) {
  const lists = activeDecks().map(d => V[d]);
  const out = []; const taken = new Set();
  const pos = lists.map(() => 0);
  while (out.length < limit && lists.some((l, i) => pos[i] < l.length)) {
    lists.forEach((l, i) => {
      while (pos[i] < l.length && out.length < limit) {
        const k = keyOf(l[pos[i]++][0]);
        if (!S.p[k] && !taken.has(k)) { taken.add(k); out.push({ k, deck: activeDecks()[i] }); break; }
      }
    });
  }
  return out;
}
function todayPlan() {
  const due = dueKeys();
  const nNew = Math.max(0, S.settings.daily - newToday());
  return { due, fresh: newCandidates(nNew) };
}
function streak() {
  let d = today(); if (!S.days[d]) d--;
  let n = 0; while (S.days[d]) { n++; d--; }
  return n;
}
function nextLabel(days) {
  if (days <= 0) return '잠시 뒤';
  if (days === 1) return '내일';
  if (days < 30) return `${days}일 뒤`;
  if (days < 365) return `${Math.round(days / 30)}달 뒤`;
  return '1년 뒤';
}

/* 채점: 0 몰라요 · 1 헷갈려요 · 2 알아요 */
function preview(k, g, failed) {
  const s = S.p[k] || { b: 0 };
  if (g === 0) return { b: 0, days: 0 };
  if (g === 1) { const b = Math.max(1, s.b > 2 ? s.b - 1 : s.b); return { b, days: failed ? 1 : Math.max(1, Math.round(INTERVALS[b] / 2)) }; }
  const b = failed ? 1 : (!S.p[k] ? 2 : Math.min(INTERVALS.length - 1, s.b + 1));
  return { b, days: INTERVALS[b] };
}
function grade(k, g, failed) {
  const isNew = !S.p[k];
  const s = S.p[k] || { b: 0, d: today(), l: 0, n: 0 };
  const r = preview(k, g, failed);
  s.b = r.b; s.d = today() + r.days; s.n = (s.n || 0) + 1;
  if (g === 0) s.l = (s.l || 0) + 1;
  S.p[k] = s;
  if (isNew) { if (S.newDay.d !== today()) S.newDay = { d: today(), n: 0 }; S.newDay.n++; }
  S.days[today()] = (S.days[today()] || 0) + 1;
  trimDays(); save();
}
function trimDays() {
  const cut = today() - 400;
  for (const d of Object.keys(S.days)) if (+d < cut) delete S.days[d];
}

/* ── 화면 도구 ─────────────────────────── */
const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n.toLocaleString('ko-KR');
let toastTimer;
function toast(msg) {
  const t = $('.toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
}
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
function dateLine(day) {
  const dt = new Date(day * DAY + new Date().getTimezoneOffset() * 60000);
  return `${dt.getMonth() + 1}월 ${dt.getDate()}일 ${WEEK[dt.getDay()]}요일`;
}
const longWord = w => w.length > 11;

/* ── 홈 ─────────────────────────────── */
function renderHome() {
  const plan = todayPlan();
  const t = today();
  const nDue = plan.due.length, nNew = plan.fresh.length, total = nDue + nNew;
  const all = [...new Set(activeDecks().flatMap(d => V[d].map(e => keyOf(e[0]))))];
  const mastered = all.filter(k => status(k) === 'done').length;
  const learning = all.filter(k => status(k) === 'learning').length;
  const st = streak();
  const studiedToday = S.days[t] || 0;

  let headline;
  if (!Object.keys(S.p).length) headline = `오늘 첫 단어 <em class="num">${nNew}개</em>부터 시작해요.`;
  else if (total === 0) headline = `오늘 할 공부를 다 끝냈어요. 내일 복습은 <em class="num">${dueKeys(t + 1).length - nDue}개</em>예요.`;
  else if (nDue && nNew) headline = `잊기 직전인 단어 <em class="num">${nDue}개</em>, 새 단어 <em class="num">${nNew}개</em>가 기다려요.`;
  else if (nDue) headline = `잊기 직전인 단어 <em class="num">${nDue}개</em>를 다시 볼 차례예요.`;
  else headline = `복습할 단어는 없어요. 새 단어 <em class="num">${nNew}개</em>를 볼 차례예요.`;

  // 다음 7일 복습 예정 (오늘 칸에는 밀린 것까지)
  const fc = Array.from({ length: 7 }, (_, i) => {
    const day = t + i;
    const n = Object.values(S.p).filter(s => (i === 0 ? s.d <= day : s.d === day)).length;
    return { day, n, label: i === 0 ? '오늘' : i === 1 ? '내일' : WEEK[new Date((day) * DAY + new Date().getTimezoneOffset() * 60000).getDay()] };
  });
  const max = Math.max(4, ...fc.map(f => f.n));
  const peak = fc.slice(1).reduce((a, f) => (f.n > a.n ? f : a), { n: 0 });
  const fcNote = !Object.keys(S.p).length
    ? '단어를 공부하면 언제 다시 볼지 여기에 쌓여요.'
    : peak.n ? `이번 주는 ${peak.label === '내일' ? '내일' : peak.label + '요일'}이 ${peak.n}개로 가장 많아요.` : '앞으로 6일 동안 복습할 단어가 없어요.';

  // 자주 틀리는 단어
  const hard = Object.entries(S.p).filter(([, s]) => s.l > 0).sort((a, b) => b[1].l - a[1].l || a[1].b - b[1].b).slice(0, 3);

  const q = S.quiz;
  view.innerHTML = `
  <div class="page home">
    <section class="greet" aria-labelledby="h-greet">
      <h1 id="h-greet">${headline}</h1>
      <p class="subline">${dateLine(t)}${st ? ` · ${st}일째 이어서 공부 중` : ''}${studiedToday ? ` · 오늘 ${studiedToday}번 답함` : ''}</p>
      ${total ? `<a class="btn btn-primary" href="#study">공부 시작 <span class="num">${total}</span></a>` : `<a class="btn" href="#quiz">퀴즈로 확인하기</a>`}
    </section>

    <div class="home-grid stagger">
      <div class="tile"><span class="tile-label">오늘 복습</span><span class="tile-value">${fmt(nDue)}<small>개</small></span><span class="tile-cap">${nDue ? '잊기 전에 한 번 더' : '밀린 복습 없음'}</span></div>
      <div class="tile"><span class="tile-label">오늘 새 단어</span><span class="tile-value">${fmt(nNew)}<small>/ ${S.settings.daily}</small></span><span class="tile-cap">${newToday() ? `${newToday()}개 봤어요` : '자주 나오는 것부터'}</span></div>
      <div class="tile"><span class="tile-label">외운 단어</span><span class="tile-value">${fmt(mastered)}<small>개</small></span><span class="tile-cap">학습 중 ${fmt(learning)}개</span></div>
      <div class="tile"><span class="tile-label">연속 공부</span><span class="tile-value">${st}<small>일</small></span><span class="tile-cap">${studiedToday ? '오늘도 했어요' : st ? '오늘 하면 이어져요' : '오늘부터 시작'}</span></div>

      <section class="panel fc-panel span-full span-9" aria-labelledby="h-fc">
        <div class="panel-head"><h2 id="h-fc">앞으로 7일 복습</h2><span class="muted num" style="font-size:14px">${fmt(Object.keys(S.p).length)}개 공부함</span></div>
        <div class="forecast ${Object.keys(S.p).length ? '' : 'empty'}" role="img" aria-label="${fc.map(f => `${f.label} ${f.n}개`).join(', ')}">
          ${fc.map((f, i) => `<div class="fc-col ${i === 0 ? 'today' : ''}"><span class="fc-n">${f.n}</span><div class="fc-track"><div class="fc-bar grow-y" style="height:${Math.max(2, (f.n / max) * 100)}%"></div></div><span class="fc-day">${f.label}</span></div>`).join('')}
        </div>
        <p class="fc-note">${fcNote}</p>
      </section>

      <section class="panel quiz-mini desk-only span-full span-3" aria-labelledby="h-qm">
        <div class="panel-head" style="margin-bottom:0"><h2 id="h-qm">퀴즈</h2></div>
        ${q ? `<div><div class="big">${q.score}<small class="muted" style="font-size:16px"> / ${q.total}</small></div><p class="muted" style="font-size:14px;margin-top:4px">${q.day === t ? '오늘' : dateLine(q.day)} ${q.mode === 'type' ? '영어 쓰기' : '뜻 고르기'}</p></div>`
             : `<p class="muted" style="font-size:15px">공부한 단어로 10문제를 풀어 봐요. 틀린 단어는 오늘 복습에 들어가요.</p>`}
        <a class="btn" href="#quiz">퀴즈 풀기</a>
      </section>

      <section class="panel span-full span-6" aria-labelledby="h-decks">
        <div class="panel-head"><h2 id="h-decks">단어장</h2><a href="#settings">공부할 단어장 고르기</a></div>
        <div class="deck-rows">
          ${DECK_ORDER.map(d => {
            const keys = V[d].map(e => keyOf(e[0]));
            const m = keys.filter(k => status(k) === 'done').length;
            const l = keys.filter(k => status(k) === 'learning').length;
            const on = S.settings.decks.includes(d);
            return `<a class="deck-row ${on ? '' : 'off'}" href="#list/${d}">
              <div><strong>${DECKS[d].full}</strong><div class="meta">외움 ${fmt(m)} · 학습 ${fmt(l)}${on ? '' : ' · 쉬는 중'}</div></div>
              <span class="pct">${Math.round((m / keys.length) * 100)}%</span>
              <div class="bar" aria-hidden="true"><i style="width:${(m / keys.length) * 100}%"></i><i class="learning" style="width:${(l / keys.length) * 100}%"></i></div>
            </a>`;
          }).join('')}
        </div>
      </section>

      <section class="panel desk-only span-full span-6" aria-labelledby="h-hard">
        <div class="panel-head"><h2 id="h-hard">자주 틀리는 단어</h2>${hard.length ? '<a href="#list/hard">모두 보기</a>' : ''}</div>
        ${hard.length ? `<div class="hard-list">${hard.map(([k, s]) => { const e = entryFor(k); return `<div class="hard-row"><span class="w">${esc(e.w)}</span><span class="m">${esc(e.m)}</span><span class="l">${s.l}번 틀림</span></div>`; }).join('')}</div>`
                      : `<p class="empty-note">아직 틀린 단어가 없어요. '몰라요'를 누르거나 퀴즈에서 틀린 단어가 여기 모여요.</p>`}
      </section>
    </div>
  </div>`;
}

/* ── 공부(카드) ─────────────────────────── */
let session = null;
function startSession() {
  const plan = todayPlan();
  const reviews = plan.due.map(k => ({ k, deck: null, kind: 'review' }));
  const news = plan.fresh.map(x => ({ ...x, kind: 'new' }));
  // 복습 3장마다 새 단어 1장을 섞는다
  const q = [];
  let ri = 0, ni = 0;
  while (ri < reviews.length || ni < news.length) {
    for (let j = 0; j < 3 && ri < reviews.length; j++) q.push(reviews[ri++]);
    if (ni < news.length) q.push(news[ni++]);
  }
  session = { queue: q, done: 0, total: q.length, failed: new Set(), stats: [0, 0, 0], revealed: false };
}
function renderStudy() {
  if (!session || (!session.queue.length && session.total === 0)) startSession();
  if (!session.queue.length) return renderDone();
  const card = session.queue[0];
  const e = entryFor(card.k, card.deck);
  const again = session.failed.has(card.k);
  const shownDone = session.done;
  const totalNow = session.done + session.queue.length;
  const kindLabel = again ? '<span class="again">다시 보기</span>' : card.kind === 'new' ? '새 단어' : '복습';
  view.innerHTML = `
  <div class="study">
    <h1 class="visually-hidden">단어 카드</h1>
    <div class="study-top">
      <span class="study-count"><b class="num">${shownDone + 1}</b> / <span class="num">${totalNow}</span></span>
      <a class="btn btn-quiet" href="#home">그만하기</a>
    </div>
    <div class="progress" aria-hidden="true"><i style="transform:scaleX(${shownDone / Math.max(1, totalNow)})"></i></div>
    <button class="card card-enter" id="card" ${session.revealed ? 'aria-disabled="true" tabindex="-1"' : 'aria-label="뜻 보기"'}>
      <span class="card-tag"><span>${kindLabel}</span><span>${DECKS[e.deck].name} ${e.rank}번째</span></span>
      <span class="headword ${longWord(e.w) ? 'long' : ''}" lang="en">${esc(e.w)}</span>
      <span class="answer ${session.revealed ? 'show' : ''}" ${session.revealed ? '' : 'hidden'}>
        <span class="pos">${esc(e.p)}</span>
        <span class="meaning" style="display:block">${esc(e.m)}</span>
      </span>
    </button>
    ${session.revealed ? `
    <div class="grades" role="group" aria-label="얼마나 알았나요">
      ${[['몰라요', 0, 'grade-no'], ['헷갈려요', 1, 'grade-mid'], ['알아요', 2, 'grade-know']].map(([label, g, cls]) => {
        const p = preview(card.k, g, again);
        return `<button class="grade ${cls}" data-g="${g}">${label}<small>${g === 0 ? '잠시 뒤 다시' : nextLabel(p.days)}</small></button>`;
      }).join('')}
    </div>
    <p class="keys">키보드: 1 몰라요 · 2 헷갈려요 · 3 알아요</p>` : `
    <button class="btn btn-primary reveal-btn" id="reveal">뜻 보기</button>
    <p class="keys">키보드: 스페이스로 뜻 보기</p>`}
  </div>`;
  $('#card').addEventListener('click', reveal);
  const rb = $('#reveal'); if (rb) rb.addEventListener('click', reveal);
  view.querySelectorAll('.grade').forEach(b => b.addEventListener('click', () => answer(+b.dataset.g)));
  if (session.revealed) $('.grade-know').focus({ preventScroll: true }); else (rb || $('#card')).focus({ preventScroll: true });
}
function reveal() {
  if (!session || session.revealed) return;
  session.revealed = true; renderStudy();
}
function answer(g) {
  if (!session || !session.revealed) return;
  const card = session.queue.shift();
  const failed = session.failed.has(card.k);
  grade(card.k, g, failed);
  session.stats[g]++;
  if (g === 0) {
    session.failed.add(card.k);
    session.queue.splice(Math.min(4, session.queue.length), 0, { ...card, kind: 'again' });
  } else {
    session.done++;
  }
  session.revealed = false;
  renderStudy();
}
function renderDone() {
  const [no, mid, yes] = session.stats;
  const tomorrow = dueKeys(today() + 1).length;
  const counted = session.total;
  view.innerHTML = `
  <div class="page done">
    <h1>${counted ? `오늘 카드 <span class="num">${counted}</span>장을 끝냈어요.` : '지금 공부할 카드가 없어요.'}</h1>
    <p class="subline">${counted ? `알아요 ${yes} · 헷갈려요 ${mid} · 몰라요 ${no} · 내일 복습 ${tomorrow}개` : `오늘 새 단어 ${S.settings.daily}개를 다 봤어요. 설정에서 하루 새 단어 수를 늘릴 수 있어요.`}</p>
    <div class="actions">
      <a class="btn btn-primary" href="#quiz">퀴즈로 확인하기</a>
      <button class="btn" id="more">새 단어 10개 더</button>
      <a class="btn btn-quiet" href="#home">홈으로</a>
    </div>
  </div>`;
  $('#more').addEventListener('click', () => {
    const extra = newCandidates(10).map(x => ({ ...x, kind: 'new' }));
    if (!extra.length) return toast('고른 단어장의 단어를 모두 봤어요');
    session = { queue: extra, done: 0, total: extra.length, failed: new Set(), stats: [0, 0, 0], revealed: false };
    renderStudy();
  });
  $('h1', view).focus?.();
}

/* ── 퀴즈 ─────────────────────────────── */
let quiz = null;
const QUIZ_PREFS = { mode: 'choice', scope: 'studied', n: 10 };
function quizPool(scope) {
  if (scope === 'studied') return Object.keys(S.p).filter(k => index.has(k));
  if (scope === 'hard') return Object.entries(S.p).filter(([, s]) => s.l > 0).map(([k]) => k);
  return [...new Set(activeDecks().flatMap(d => V[d].map(e => keyOf(e[0]))))];
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function renderQuizSetup() {
  const counts = { studied: quizPool('studied').length, hard: quizPool('hard').length, all: quizPool('all').length };
  if (QUIZ_PREFS.scope !== 'all' && counts[QUIZ_PREFS.scope] < 4) QUIZ_PREFS.scope = counts.studied >= 4 ? 'studied' : 'all';
  const seg = (name, items) => `<div class="chips" role="radiogroup">${items.map(([v, label, dis]) => `<button class="chip" role="radio" data-${name}="${v}" aria-checked="${QUIZ_PREFS[name] === v}" ${dis ? 'disabled style="opacity:.4"' : ''}>${label}</button>`).join('')}</div>`;
  view.innerHTML = `
  <div class="page">
    <div class="title-row"><div><h1 class="page-title">퀴즈</h1><p class="subline">틀린 단어는 오늘 복습으로 다시 들어가요.</p></div></div>
    <div class="setup">
      <div class="setup-group"><h2>문제 형식</h2>${seg('mode', [['choice', '뜻 고르기'], ['type', '영어 쓰기']])}
        <p>${QUIZ_PREFS.mode === 'choice' ? '영어 단어를 보고 네 개 중에서 뜻을 골라요.' : '뜻을 보고 영어 단어를 직접 써요.'}</p></div>
      <div class="setup-group"><h2>어떤 단어로</h2>${seg('scope', [['studied', `공부한 단어 ${fmt(counts.studied)}`, counts.studied < 4], ['hard', `자주 틀린 단어 ${fmt(counts.hard)}`, counts.hard < 4], ['all', `고른 단어장 전체 ${fmt(counts.all)}`]])}</div>
      <div class="setup-group"><h2>문제 수</h2>${seg('n', [[10, '10문제'], [20, '20문제'], [30, '30문제']])}</div>
      <div><button class="btn btn-primary" id="go">시작하기</button></div>
    </div>
  </div>`;
  view.querySelectorAll('[data-mode],[data-scope],[data-n]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.mode) QUIZ_PREFS.mode = b.dataset.mode;
    if (b.dataset.scope) QUIZ_PREFS.scope = b.dataset.scope;
    if (b.dataset.n) QUIZ_PREFS.n = +b.dataset.n;
    renderQuizSetup();
  }));
  $('#go').addEventListener('click', startQuiz);
}
function startQuiz() {
  const pool = shuffle(quizPool(QUIZ_PREFS.scope));
  const qs = pool.slice(0, QUIZ_PREFS.n).map(k => {
    const e = entryFor(k);
    if (QUIZ_PREFS.mode === 'type') return { e };
    const same = V[e.deck];
    const opts = new Set([e.m]);
    let guard = 0;
    while (opts.size < 4 && guard++ < 200) {
      const r = same[Math.floor(Math.random() * same.length)];
      if (keyOf(r[0]) !== k && r[2] !== e.m) opts.add(r[2]);
    }
    return { e, opts: shuffle([...opts]) };
  });
  quiz = { mode: QUIZ_PREFS.mode, qs, i: 0, score: 0, wrong: [], answered: false };
  renderQuiz();
}
function renderQuiz() {
  if (!quiz) return renderQuizSetup();
  if (quiz.i >= quiz.qs.length) return renderQuizResult();
  const { e, opts } = quiz.qs[quiz.i];
  view.innerHTML = `
  <div class="quiz">
    <h1 class="visually-hidden">퀴즈 문제</h1>
    <div class="study-top">
      <span class="study-count"><b class="num">${quiz.i + 1}</b> / <span class="num">${quiz.qs.length}</span> · 맞힘 <span class="num" id="qscore">${quiz.score}</span></span>
      <a class="btn btn-quiet" href="#quiz" id="quit">그만하기</a>
    </div>
    <div class="progress" aria-hidden="true"><i style="transform:scaleX(${quiz.i / quiz.qs.length})"></i></div>
    <div class="q-prompt card-enter">
      ${quiz.mode === 'choice'
        ? `<span class="headword ${longWord(e.w) ? 'long' : ''}" lang="en">${esc(e.w)}</span>`
        : `<span class="pos">${esc(e.p)} · ${DECKS[e.deck].name}</span><span class="meaning-q">${esc(e.m)}</span>`}
    </div>
    ${quiz.mode === 'choice'
      ? `<div class="options" role="group" aria-label="뜻 고르기">${opts.map((o, j) => `<button class="option" data-o="${esc(o)}"><span class="k">${j + 1}</span><span>${esc(o)}</span></button>`).join('')}</div>`
      : `<form class="type-row" id="tform" autocomplete="off"><label class="visually-hidden" for="tin">영어 단어</label><input id="tin" lang="en" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><button class="btn btn-primary" style="min-height:56px">확인</button></form>`}
    <div class="feedback" aria-live="polite"></div>
  </div>`;
  $('#quit').addEventListener('click', () => { quiz = null; });
  if (quiz.mode === 'choice') {
    view.querySelectorAll('.option').forEach(b => b.addEventListener('click', () => pickOption(b)));
  } else {
    $('#tform').addEventListener('submit', ev => { ev.preventDefault(); checkTyped(); });
    $('#tin').focus();
  }
}
function markQuiz(ok) {
  const { e } = quiz.qs[quiz.i];
  quiz.answered = true;
  if (ok) { quiz.score++; const qs = $("#qscore"); if (qs) qs.textContent = quiz.score; }
  else {
    quiz.wrong.push(e.k);
    const s = S.p[e.k] || { b: 0, d: today(), l: 0, n: 0 };
    s.b = 0; s.d = today(); s.l = (s.l || 0) + 1; S.p[e.k] = s; save();
  }
}
function pickOption(btn) {
  if (quiz.answered) return;
  const { e } = quiz.qs[quiz.i];
  const ok = btn.dataset.o === e.m;
  markQuiz(ok);
  view.querySelectorAll('.option').forEach(b => { b.disabled = true; if (b.dataset.o === e.m) b.classList.add('right'); });
  if (!ok) btn.classList.add('wrong');
  showNext(ok, e);
}
const norm = s => s.toLowerCase().replace(/[^a-z\- ]/g, '').replace(/\s+/g, ' ').trim();
function checkTyped() {
  const inp = $('#tin');
  if (quiz.answered) return nextQ();
  if (!inp.value.trim()) return inp.focus();
  const { e } = quiz.qs[quiz.i];
  const ok = norm(inp.value) === norm(e.w);
  markQuiz(ok);
  inp.classList.add(ok ? 'right' : 'wrong'); inp.readOnly = true;
  showNext(ok, e);
}
function showNext(ok, e) {
  const fb = $('.feedback');
  fb.innerHTML = `<p>${ok ? '<span class="good">맞았어요.</span>' : '<span class="bad">틀렸어요.</span> 정답'} <span class="w" lang="en">${esc(e.w)}</span> — ${esc(e.p)} ${esc(e.m)}</p>
    <button class="btn btn-primary" id="nextq" style="margin-top:16px">${quiz.i + 1 < quiz.qs.length ? '다음 문제' : '결과 보기'}</button>`;
  $('#nextq').addEventListener('click', nextQ);
  $('#nextq').focus({ preventScroll: true });
}
function nextQ() { quiz.i++; quiz.answered = false; renderQuiz(); }
function renderQuizResult() {
  S.quiz = { score: quiz.score, total: quiz.qs.length, day: today(), mode: quiz.mode }; save();
  const wrong = quiz.wrong.map(k => entryFor(k));
  view.innerHTML = `
  <div class="page done">
    <h1><span class="num">${quiz.qs.length}</span>문제 중 <span class="num">${quiz.score}</span>개 맞혔어요.</h1>
    <p class="subline">${wrong.length ? `틀린 ${wrong.length}개는 오늘 복습에 넣었어요.` : '하나도 틀리지 않았어요.'}</p>
    ${wrong.length ? `<div class="result-list">${wrong.map(e => `<div class="hard-row"><span class="w" lang="en">${esc(e.w)}</span><span class="m">${esc(e.m)}</span></div>`).join('')}</div>` : ''}
    <div class="actions">
      ${wrong.length ? '<a class="btn btn-primary" href="#study">틀린 단어 복습하기</a>' : ''}
      <button class="btn" id="again">한 번 더</button>
      <a class="btn btn-quiet" href="#home">홈으로</a>
    </div>
  </div>`;
  $('#again').addEventListener('click', startQuiz);
  session = null;   // 복습 목록이 바뀌었으니 공부 순서를 새로 짠다
  quiz = null;
}

/* ── 단어장 ─────────────────────────────── */
const LIST = { deck: 'toeic', filter: 'all', q: '', limit: 60, open: null };
function renderList(param) {
  if (param && (DECKS[param] || param === 'hard')) {
    if (param === 'hard') LIST.filter = 'hard'; else { LIST.deck = param; if (LIST.filter === 'hard') LIST.filter = 'all'; }
  }
  view.innerHTML = `
  <div class="page">
    <div class="title-row"><div><h1 class="page-title">단어장</h1><p class="subline">자주 나오는 순서예요. 단어를 누르면 외움으로 표시하거나 처음부터 다시 배울 수 있어요.</p></div></div>
    <div class="list-tools">
      <div class="seg" role="group" aria-label="단어장">${DECK_ORDER.map(d => `<button data-deck="${d}" aria-pressed="${LIST.deck === d}">${DECKS[d].name} <span class="num">${fmt(V[d].length)}</span></button>`).join('')}</div>
      <label class="search"><span class="visually-hidden">단어 찾기</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input id="lq" type="search" placeholder="영어나 뜻으로 찾기" value="${esc(LIST.q)}" enterkeyhint="search"></label>
      <div class="chips" role="radiogroup" aria-label="상태">${[['all', '전체'], ['new', '새 단어'], ['learning', '학습 중'], ['done', '외움'], ['hard', '자주 틀림']].map(([v, l]) => `<button class="chip" role="radio" data-f="${v}" aria-checked="${LIST.filter === v}">${l}</button>`).join('')}</div>
    </div>
    <div id="lbody"></div>
  </div>`;
  view.querySelectorAll('[data-deck]').forEach(b => b.addEventListener('click', () => { LIST.deck = b.dataset.deck; LIST.limit = 60; LIST.open = null; renderList(); }));
  view.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { LIST.filter = b.dataset.f; LIST.limit = 60; LIST.open = null; renderList(); }));
  const lq = $('#lq');
  lq.addEventListener('input', () => { LIST.q = lq.value; LIST.limit = 60; renderListBody(); });
  renderListBody();
}
function renderListBody() {
  const q = LIST.q.trim().toLowerCase();
  const rows = V[LIST.deck].map(([w, p, m], i) => ({ k: keyOf(w), w, p, m, rank: i + 1 })).filter(r => {
    const s = status(r.k);
    if (LIST.filter === 'hard') { if (!(S.p[r.k] && S.p[r.k].l > 0)) return false; }
    else if (LIST.filter !== 'all' && s !== LIST.filter) return false;
    return !q || r.w.toLowerCase().includes(q) || r.m.includes(q);
  });
  const t = today();
  const stLabel = r => {
    const s = S.p[r.k];
    if (!s) return '<span class="pill pill-new">새 단어</span>';
    if (s.b >= MASTERED) return `<span class="pill pill-done">외움</span>`;
    return `<span class="pill pill-learning">${s.d <= t ? '오늘 복습' : nextLabel(s.d - t)}</span>`;
  };
  const shown = rows.slice(0, LIST.limit);
  $('#lbody').innerHTML = `
    <p class="list-count">${DECKS[LIST.deck].full} ${fmt(rows.length)}개${q ? ` · '${esc(LIST.q)}' 찾음` : ''}</p>
    ${rows.length ? `<ul class="words">${shown.map(r => `
      <li class="word-row">
        <button class="word-btn" data-k="${esc(r.k)}" aria-expanded="${LIST.open === r.k}">
          <span class="rank">${r.rank}</span><span class="w" lang="en">${esc(r.w)}</span>
          <span class="m">${esc(r.p)} · ${esc(r.m)}</span><span class="st">${stLabel(r)}</span>
        </button>
        ${LIST.open === r.k ? `<div class="word-more">
          ${status(r.k) !== 'done' ? `<button class="btn" data-act="know" data-k="${esc(r.k)}">이미 알아요</button>` : ''}
          ${S.p[r.k] ? `<button class="btn" data-act="reset" data-k="${esc(r.k)}">처음부터 다시</button>` : ''}
          ${S.p[r.k] ? `<span class="muted" style="font-size:13px;align-self:center">${S.p[r.k].n || 0}번 봄 · ${S.p[r.k].l || 0}번 틀림</span>` : ''}
        </div>` : ''}
      </li>`).join('')}</ul>` : `<p class="empty-note">${q ? '찾는 단어가 없어요. 철자를 확인하거나 다른 단어장에서 찾아보세요.' : '이 상태인 단어가 아직 없어요.'}</p>`}
    ${rows.length > LIST.limit ? `<div class="more-wrap"><button class="btn" id="lmore">더 보기 <span class="num">${fmt(rows.length - LIST.limit)}</span>개 남음</button></div>` : ''}`;
  $('#lbody').querySelectorAll('.word-btn').forEach(b => b.addEventListener('click', () => { LIST.open = LIST.open === b.dataset.k ? null : b.dataset.k; renderListBody(); }));
  $('#lbody').querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.k;
    if (b.dataset.act === 'know') { S.p[k] = { ...(S.p[k] || { l: 0, n: 0 }), b: MASTERED, d: today() + INTERVALS[MASTERED] }; toast('외움으로 표시했어요. 15일 뒤에 한 번 확인해요'); }
    else { delete S.p[k]; toast('새 단어로 되돌렸어요'); }
    save(); session = null; renderListBody();
  }));
  const more = $('#lmore'); if (more) more.addEventListener('click', () => { LIST.limit += 120; renderListBody(); });
}

/* ── 설정 ─────────────────────────────── */
let resetArmed = false;
function renderSettings() {
  view.innerHTML = `
  <div class="page">
    <div class="title-row"><div><h1 class="page-title">설정</h1><p class="subline">기록은 이 기기에만 저장돼요. 기기를 바꿀 땐 백업 파일을 옮겨 주세요.</p></div></div>
    <div class="settings">
      <section class="panel"><h2>하루 새 단어</h2><p>복습은 따로 계산돼요. 처음엔 20개를 권해요.</p>
        <div class="chips" role="radiogroup">${[10, 20, 30, 50, 100].map(n => `<button class="chip" role="radio" data-daily="${n}" aria-checked="${S.settings.daily === n}">${n}개</button>`).join('')}</div></section>
      <section class="panel"><h2>공부할 단어장</h2><p>고른 단어장에서 번갈아 가며 자주 나오는 단어부터 나와요.</p>
        <div class="chips">${DECK_ORDER.map(d => `<button class="chip" data-deck="${d}" aria-pressed="${S.settings.decks.includes(d)}">${DECKS[d].full} ${fmt(V[d].length)}</button>`).join('')}</div></section>
      <section class="panel"><h2>기록 백업</h2><p>공부 기록을 파일로 저장하거나, 저장한 파일을 불러와요.</p>
        <div class="chips"><button class="btn" id="exp">백업 파일 저장</button><label class="btn" for="imp">백업 불러오기</label><input id="imp" type="file" accept="application/json,.json" class="visually-hidden"></div></section>
      <section class="panel"><h2>기록 지우기</h2><p>공부한 기록을 모두 지우고 처음부터 시작해요. 되돌릴 수 없어요.</p>
        <button class="btn btn-danger" id="reset">${resetArmed ? '한 번 더 누르면 모두 지워져요' : '기록 모두 지우기'}</button></section>
    </div>
  </div>`;
  view.querySelectorAll('[data-daily]').forEach(b => b.addEventListener('click', () => { S.settings.daily = +b.dataset.daily; save(); session = null; renderSettings(); }));
  view.querySelectorAll('[data-deck]').forEach(b => b.addEventListener('click', () => {
    const d = b.dataset.deck; const set = new Set(S.settings.decks);
    if (set.has(d)) { if (set.size === 1) return toast('단어장은 하나 이상 골라야 해요'); set.delete(d); } else set.add(d);
    S.settings.decks = DECK_ORDER.filter(x => set.has(x)); save(); session = null; renderSettings();
  }));
  $('#exp').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    const dt = new Date(); a.download = `외움-백업-${dt.toISOString().slice(0, 10)}.json`; // taste-skill-ignore
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#imp').addEventListener('change', async ev => {
    const f = ev.target.files[0]; if (!f) return;
    try {
      const s = JSON.parse(await f.text());
      if (!s || s.v !== 1 || typeof s.p !== 'object') throw new Error();
      S = Object.assign(fresh(), s); save(); session = null; toast(`불러왔어요. 공부한 단어 ${fmt(Object.keys(S.p).length)}개`); renderSettings();
    } catch (e) { toast('외움 백업 파일이 아니에요. 다른 파일을 골라 주세요'); }
  });
  $('#reset').addEventListener('click', () => {
    if (!resetArmed) { resetArmed = true; renderSettings(); setTimeout(() => { resetArmed = false; }, 5000); return; }
    resetArmed = false; S = fresh(); save(); session = null; toast('기록을 모두 지웠어요'); renderSettings();
  });
}

/* ── 이동 ─────────────────────────────── */
const ROUTES = { home: renderHome, study: renderStudy, quiz: () => (quiz ? renderQuiz() : renderQuizSetup()), list: renderList, settings: renderSettings };
function route() {
  const [name, param] = (location.hash.slice(1) || 'home').split('/');
  const r = ROUTES[name] ? name : 'home';
  if (r !== 'study' && session && !session.queue.length) session = null;
  document.querySelectorAll('.tab').forEach(t => t.toggleAttribute('aria-current', false));
  document.querySelectorAll(`.tab[data-route="${r}"]`).forEach(t => t.setAttribute('aria-current', 'page'));
  document.body.dataset.route = r;
  if (r === 'home') session = session && session.queue.length ? session : null;
  ROUTES[r](param);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
document.addEventListener('keydown', ev => {
  if (ev.target.matches?.('input, textarea') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const r = (location.hash.slice(1) || 'home').split('/')[0];
  if (r === 'study' && session) {
    if ((ev.key === ' ' || ev.key === 'Enter') && !session.revealed) { ev.preventDefault(); reveal(); }
    else if (session.revealed && ['1', '2', '3'].includes(ev.key)) { ev.preventDefault(); answer(+ev.key - 1); }
  } else if (r === 'quiz' && quiz && quiz.mode === 'choice' && !quiz.answered && ['1', '2', '3', '4'].includes(ev.key)) {
    const b = view.querySelectorAll('.option')[+ev.key - 1]; if (b) pickOption(b);
  }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && (location.hash || '#home').startsWith('#home')) renderHome(); });
route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
})();
