'use strict';
/* ===== 저장소 ===== */
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
};
const $ = id => document.getElementById(id);
const DAY = 86400000;
const INTERVALS = [1, 3, 7, 14, 30]; // 알았다를 누를 때마다 다음 간격(일)

let baseCards = [];                       // data/cards.json
let localCards = LS.get('ma_cards', {});  // 기기에서 추가·수정한 카드 {id: card}
let deleted = LS.get('ma_deleted', []);   // 삭제한 id
let prog = LS.get('ma_prog', {});         // {id: {step, due, wrong}}
let stars = LS.get('ma_stars', []);       // ★ 표시한 카드 id
let baseSums = [];                        // data/summaries.json
let localSums = LS.get('ma_sums', {});    // 기기에서 추가한 요약 {id: summary}
let delSums = LS.get('ma_delsums', []);
const MANAGE = new URLSearchParams(location.search).has('manage');   // 검수·추가 화면 (manage.html 로 들어옴)
let curSubject = MANAGE ? '*' : LS.get('ma_subject', null); // 처음 화면에서 고른 과목 (null = 아직 안 고름, '*' = 전체)
let bWrong = LS.get('ma_bwrong', {});        // 빈칸 추론에서 틀린 빈칸 {카드id: [빈칸 번호...]}

function saveAll() { LS.set('ma_bwrong', bWrong); LS.set('ma_cards', localCards); LS.set('ma_deleted', deleted); LS.set('ma_prog', prog); LS.set('ma_stars', stars); LS.set('ma_sums', localSums); LS.set('ma_delsums', delSums); }
function allSums() { const m = {}; baseSums.forEach(s => m[s.id] = s); Object.values(localSums).forEach(s => m[s.id] = s); return Object.values(m).filter(s => !delSums.includes(s.id)).sort((a, b) => (b.lessonDate || '').localeCompare(a.lessonDate || '')); }
function today() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function allCards() {
  const map = {};
  baseCards.forEach(c => map[c.id] = c);
  Object.values(localCards).forEach(c => map[c.id] = c);
  return Object.values(map).filter(c => !deleted.includes(c.id));
}
const confirmed = () => allCards().filter(c => c.status === '확정');

function filterCards(subject, scope) {
  let list = confirmed();
  if (subject && subject !== '*') list = list.filter(c => c.subject === subject);
  const now = Date.now();
  if (scope === 'due') list = list.filter(c => !prog[c.id] || prog[c.id].due <= now);
  if (scope === 'wrong') list = list.filter(c => prog[c.id] && prog[c.id].wrong > 0);
  if (scope === 'today') list = list.filter(c => c.lessonDate === today());
  if (scope === 'star') list = list.filter(c => stars.includes(c.id));
  return list;
}
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// known: true(알았다) / 'mid'(애매: 내일 다시, 단계 유지) / false(몰랐다)
function grade(id, known) {
  const p = prog[id] || { step: 0, due: 0, wrong: 0 };
  if (known === 'mid') { p.due = Date.now() + 1 * DAY; p.step = Math.max(0, p.step - 1); }
  else if (known) { p.due = Date.now() + INTERVALS[Math.min(p.step, INTERVALS.length - 1)] * DAY; p.step++; if (p.wrong > 0) p.wrong--; }
  else { p.step = 0; p.due = Date.now() + 1 * DAY; p.wrong = (p.wrong || 0) + 1; }
  prog[id] = p; saveAll();
}

/* ===== 공통 UI ===== */
function subjects() { return [...new Set([...allCards(), ...allSums()].map(c => c.subject).filter(Boolean))]; }
function fillSubjectSelect(sel) {
  // 과목을 골랐으면 모든 탭이 그 과목만 보여 줌 (선택 상자는 숨김)
  if (curSubject && curSubject !== '*') { sel.innerHTML = `<option>${esc(curSubject)}</option>`; sel.value = curSubject; sel.classList.add('hidden'); return; }
  sel.classList.remove('hidden');
  const cur = sel.value;
  sel.innerHTML = '<option value="*">전체 과목</option>' + subjects().map(s => `<option>${esc(s)}</option>`).join('');
  if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
}
// 파트(큰 단원)·단원별로 나눠 보기. 값: '*' | 'P:03' (03-1~03-5 묶음) | 'U:03-1 4·19 혁명'
function unitPart(u) { const code = String(u || '기타').split(' ')[0]; const i = code.lastIndexOf('-'); return i > 0 ? code.slice(0, i) : code; }
function inPart(c, v) { return !v || v === '*' || (v.startsWith('P:') ? unitPart(c.unit) === v.slice(2) : (c.unit || '기타') === v.slice(2)); }
function fillPartSelect(sel, subjSel) {
  const s = $(subjSel).value, list = confirmed().filter(c => s === '*' || c.subject === s);
  const units = [...new Set(list.slice().sort(byOrder).map(c => c.unit || '기타'))];
  const parts = [...new Set(units.map(unitPart))];
  const n = f => list.filter(f).length;
  const cur = sel.value || LS.get('ma_' + sel.id, '*');
  sel.innerHTML = `<option value="*">전체 단원 (${list.length})</option>` + parts.map(p => {
    const us = units.filter(u => unitPart(u) === p);
    return `<optgroup label="${esc(p)} 단원">` + (us.length > 1 ? `<option value="P:${esc(p)}">${esc(p)} 단원 전체 (${n(c => unitPart(c.unit) === p)})</option>` : '') +
      us.map(u => `<option value="U:${esc(u)}">${esc(u)} (${n(c => (c.unit || '기타') === u)})</option>`).join('') + '</optgroup>';
  }).join('');
  sel.value = [...sel.options].some(o => o.value === cur) ? cur : '*';
}
function refreshCommon() {
  ['fSubject', 'wSubject', 'mSubject'].forEach(id => fillSubjectSelect($(id)));
  fillPartSelect($('fPart'), 'fSubject'); fillPartSelect($('wPart'), 'wSubject');
  const pend = allCards().filter(c => c.status !== '확정').length;
  $('pendingBadge').textContent = pend || '';
  const sj = curSubject && curSubject !== '*' ? curSubject : '*';
  $('txtTab').classList.toggle('hidden', MANAGE || !baseTxts.some(t => sj === '*' || t.subject === sj)); // 원문이 있는 과목만 원문 탭
  $('srcTab').classList.toggle('hidden', MANAGE || !baseSrcs.some(s => sj === '*' || s.subject === sj)); // 사료가 있는 과목만 사료 탭
  $('mmTab').classList.toggle('hidden', MANAGE || !baseMaps[sj]); // 마인드맵 뼈대가 있는 과목만 마인드맵 탭
  $('subjTitle').textContent = MANAGE ? '관리 · 검수와 추가' : sj === '*' ? '암기장' : sj;
  $('countInfo').textContent = MANAGE ? `검수대기 ${pend}` : `카드 ${filterCards(sj, 'all').length} · 오늘 복습 ${filterCards(sj, 'due').length}`;
}

/* ===== 처음 화면: 과목 고르기 ===== */
function showPicker() {
  const list = subjects();
  $('pickList').innerHTML = list.map(s => {
    const n = confirmed().filter(c => c.subject === s).length;
    const units = new Set(confirmed().filter(c => c.subject === s).map(c => c.unit)).size;
    const due = filterCards(s, 'due').length;
    return `<button class="ptile" data-s="${esc(s)}"><span class="ic">${SUBJ_ICON[s] || '📚'}</span><b>${esc(s)}</b><small>단원 ${units} · 카드 ${n}</small>${due ? `<span class="due">오늘 복습 ${due}</span>` : '<span class="due done">복습 완료</span>'}</button>`;
  }).join('') || '<p class="muted">아직 과목이 없어요.</p>';
  $('pickList').querySelectorAll('.ptile').forEach(b => b.onclick = () => pickSubject(b.dataset.s));
  $('picker').classList.remove('hidden');
  ['topBar'].forEach(id => $(id).classList.add('hidden'));
  document.querySelector('main').classList.add('hidden'); document.querySelector('.tabs').classList.add('hidden');
}
const SUBJ_ICON = { '한국사': '🏛️', '수학': '📐', '통합과학': '🔬', '통합사회': '🌏', '국어': '📖', '영어': '🔤' };
function pickSubject(s, tab) {
  curSubject = s; LS.set('ma_subject', s);
  $('picker').classList.add('hidden'); $('topBar').classList.remove('hidden');
  document.querySelector('main').classList.remove('hidden'); document.querySelector('.tabs').classList.remove('hidden');
  bUnit = null; refreshCommon();
  goTab(tab || 'blank');
}
$('pickBtn').onclick = showPicker;
function goTab(t) { document.querySelector(`.tabs button[data-tab="${t}"]`).click(); }

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
  $('sheet').classList.remove('show');
  if (!MANAGE) LS.set('ma_tab', b.dataset.tab);
  if (b.dataset.tab === 'cards') { syncCMode(); startCMode(true); }
  if (b.dataset.tab === 'blank') renderBlank();
  window.scrollTo(0, 0);
  if (b.dataset.tab === 'review') renderReview();
  if (b.dataset.tab === 'sum') renderSums();
  if (b.dataset.tab === 'src') { srcOrder = null; renderSrc(); }
  if (b.dataset.tab === 'txt') renderTxt();
  if (b.dataset.tab === 'mm') renderMM();
  if (b.dataset.tab === 'walk') $('wShowA').checked = LS.get('ma_wshowa', null) ?? curSubject === '국어'; // 국어는 기본으로 답을 같이 보여 줌
  refreshCommon();
});

// 카드에 붙은 작품 구절 [[원문, 해석], ...] (국어)
function refHtml(c) { return (c.ref || []).map(([o, t]) => `<div class="rl"><div class="ro">${esc(o)}</div>${t ? `<div class="rt">${esc(t)}</div>` : ''}</div>`).join(''); }

/* ===== 카드 모드 ===== */
let deck = [], di = 0, shown = false;
// 카드 묶음(순서·위치)도 저장 → 새로고침·탭 이동 후에도 보던 카드부터 이어서. 범위를 바꾸면 새로 섞음.
function deckKey() { return [$('fSubject').value, $('fScope').value, $('fPart').value, $('fShuffle').checked].join('|'); }
function saveDeck() { LS.set('ma_deck', { key: deckKey(), ids: deck.map(c => c.id), di }); }
function startDeck(resume) {
  const saved = LS.get('ma_deck', null);
  if (resume && saved && saved.key === deckKey()) {
    const m = {}; allCards().forEach(c => m[c.id] = c);
    deck = saved.ids.map(id => m[id]).filter(c => c && c.status === '확정'); di = Math.min(saved.di || 0, deck.length);
  } else {
    deck = filterCards($('fSubject').value, $('fScope').value).filter(c => inPart(c, $('fPart').value)).sort(byOrder);
    if ($('fShuffle').checked) deck = shuffle(deck);
    di = 0;
  }
  saveDeck(); showCard();
}
function showCard() {
  shown = false;
  $('cA').classList.add('hidden'); $('cExp').classList.add('hidden'); $('cRef').classList.add('hidden'); $('cRef').innerHTML = ''; $('cHint').classList.remove('hidden');
  $('cStar').classList.toggle('hidden', di >= deck.length);
  if (di >= deck.length) {
    $('cMeta').textContent = ''; $('cQ').textContent = deck.length ? '이번 묶음 끝! 🎉' : '볼 카드가 없어요';
    $('cHint').textContent = deck.length ? '' : '범위를 바꿔 보세요';
    $('cProgress').textContent = ''; return;
  }
  const c = deck[di];
  $('cMeta').textContent = [c.subject, c.unit, c.lessonDate].filter(Boolean).join(' · ');
  const rev = $('fReverse').checked;
  $('cQ').textContent = rev ? c.a : c.q; $('cA').textContent = rev ? c.q : c.a; $('cHint').textContent = '탭해서 답 보기';
  $('cExp').textContent = c.exp ? '💡 ' + c.exp : '';
  $('cRef').innerHTML = refHtml(c);
  $('cStar').textContent = stars.includes(c.id) ? '★' : '☆';
  $('cProgress').textContent = `${di + 1} / ${deck.length}`;
}
$('cardBox').onclick = e => { if (e.target.id === 'cStar') return; if (di < deck.length) { shown = !shown; $('cA').classList.toggle('hidden', !shown); $('cExp').classList.toggle('hidden', !shown || !deck[di].exp); $('cRef').classList.toggle('hidden', !shown || !(deck[di].ref || []).length); $('cHint').classList.toggle('hidden', shown); } };
$('cStar').onclick = e => { e.stopPropagation(); const id = deck[di]?.id; if (!id) return; stars = stars.includes(id) ? stars.filter(x => x !== id) : [...stars, id]; saveAll(); $('cStar').textContent = stars.includes(id) ? '★' : '☆'; };
function answerCard(k) { if (di >= deck.length) return; grade(deck[di].id, k); di++; saveDeck(); showCard(); refreshCommon(); }
$('bRight').onclick = () => answerCard(true);
$('bWrong').onclick = () => answerCard(false);
$('bMid').onclick = () => answerCard('mid');
// 기록 초기화: 지금 고른 과목·단원의 카드 기록(알았다·몰랐다·복습 날짜)을 지워 처음부터 다시 나오게 함. ★ 표시는 그대로.
$('cReset').onclick = () => {
  const ids = confirmed().filter(c => ($('fSubject').value === '*' || c.subject === $('fSubject').value) && inPart(c, $('fPart').value)).map(c => c.id);
  const n = ids.filter(id => prog[id] || bWrong[id]).length;
  const label = $('fPart').selectedOptions[0]?.textContent.replace(/\s*\(\d+\)$/, '') || '이 범위';
  if (!n) { alert('초기화할 기록이 없어요.'); return; }
  if (!confirm(`「${label}」 카드 ${n}장의 기록(알았다·몰랐다)을 지울까요?\n모든 카드가 다시 '오늘 복습할 카드'에 나와요.`)) return;
  ids.forEach(id => { delete prog[id]; delete bWrong[id]; }); clearBState(ids.map(id => ({ id })));
  saveAll(); startDeck(); refreshCommon();
};
['fSubject', 'fScope', 'fShuffle', 'fReverse'].forEach(id => $(id).onchange = () => { LS.set('ma_' + id, $(id).type === 'checkbox' ? $(id).checked : $(id).value); startDeck(); });
['fScope', 'fShuffle', 'fReverse'].forEach(id => { const v = LS.get('ma_' + id, null); if (v !== null) $(id).type === 'checkbox' ? $(id).checked = v : $(id).value = v; });
$('fSubject').addEventListener('change', () => { fillPartSelect($('fPart'), 'fSubject'); startDeck(); });
$('fPart').onchange = () => { LS.set('ma_fPart', $('fPart').value); startCMode(false); };
$('wSubject').addEventListener('change', () => fillPartSelect($('wPart'), 'wSubject'));
$('wPart').onchange = () => LS.set('ma_wPart', $('wPart').value);

/* ===== 빈칸 추론 ===== */
// 문장을 [글자, 빈칸, 글자 ...] 조각으로 나눔. 빈칸끼리 겹치면 긴 것을 우선.
function segments(c) {
  const s = c.sentence || '', taken = [];
  (c.blanks || []).filter(Boolean).slice().sort((a, b) => b.length - a.length).forEach(k => {
    let from = 0, i;
    while ((i = s.indexOf(k, from)) >= 0) {
      if (!taken.some(t => i < t.e && i + k.length > t.s)) { taken.push({ s: i, e: i + k.length, k }); break; }
      from = i + 1;
    }
  });
  taken.sort((a, b) => a.s - b.s);
  const out = []; let pos = 0;
  taken.forEach(t => { if (t.s > pos) out.push({ t: s.slice(pos, t.s) }); out.push({ b: t.k }); pos = t.e; });
  if (pos < s.length) out.push({ t: s.slice(pos) });
  return out;
}
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
function chosung(w) { return [...w].map(ch => { const c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch; }).join(''); }
const normAns = s => String(s).replace(/[\s·.,'"‘’“”()~-]/g, '').toLowerCase();
const byOrder = (a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.lessonDate || '').localeCompare(b.lessonDate || '') || (a.unit || '').localeCompare(b.unit || '') || String(a.id).localeCompare(String(b.id));

// 빈칸 진행 상태는 기기에 저장 → 새로고침해도 이어서 함. bState[카드id-번호] = 'shown'(답 봄) | 'ok'(알았음) | 'no'(몰랐음)
let bState = LS.get('ma_bstate', {}), bUnitBySubj = LS.get('ma_bunit', {});
let bUnit = bUnitBySubj[LS.get('ma_subject', '')] || null;
const saveBState = () => LS.set('ma_bstate', bState);
function clearBState(cards) { cards.forEach(c => Object.keys(bState).forEach(k => { if (k.startsWith(c.id + '-') && /^\d+$/.test(k.slice(c.id.length + 1))) delete bState[k]; })); saveBState(); }
/* 난이도(단계): 1 큰 틀(소제목마다 핵심 문장 1~2개, 핵심 빈칸만) → 2 핵심 빈칸(모든 문장) → 3 전체 빈칸
   데이터로 정할 수도 있음: 카드 core = [핵심 빈칸...], lv = 1(큰 틀 문장) / 2(세부 문장) */
let bLevel = LS.get('ma_blevel', 3);
const normKey = s => String(s).replace(/[\s·.,'"‘’“”()~\-『』「」]/g, '').toLowerCase();
const NAMED = /\d|『|「|(회|당|단|사건|운동|선언|회담|조약|협정|법|론|군|대|혁명|정부|정변|항쟁|의거|시위|체제|헌법|계획|사학|학회|연맹|동맹|교|제|권|성명|부|소|원|사)$/;
function coreBlanks(c) {
  const bs = (c.blanks || []).filter(Boolean);
  if (Array.isArray(c.core) && c.core.length) return bs.filter(b => c.core.includes(b));
  const a = normKey(c.a || ''), hit = bs.filter(b => normKey(b) && a.includes(normKey(b)));
  if (hit.length) return hit;
  const score = b => { const k = normKey(b); return [...new Set(k)].filter(ch => a.includes(ch)).length / Math.max(1, k.length); };
  return bs.length ? [bs.slice().sort((x, y) => score(y) - score(x))[0]] : [];
}
// 큰 틀 문장: 소제목마다 핵심 빈칸이 이름·사건·연도인 문장 앞에서 2개 (없으면 첫 문장)
function frameIds(list) {
  const ids = new Set(), byTopic = {};
  list.forEach(c => (byTopic[(c.unit || '') + '|' + (c.topic || '')] ||= []).push(c));
  Object.values(byTopic).forEach(cs => {
    const tagged = cs.filter(c => c.lv === 1);
    const pick = tagged.length ? tagged : (cs.filter(c => c.lv !== 2 && coreBlanks(c).some(b => NAMED.test(b))).slice(0, 2));
    (pick.length ? pick : cs.slice(0, 1)).forEach(c => ids.add(c.id));
  });
  return ids;
}
function blankCards() {
  return filterCards(curSubject && curSubject !== '*' ? curSubject : '*', 'all').filter(c => c.sentence && segments(c).some(x => x.b)).sort(byOrder);
}
// 저장된 '몰랐음' 빈칸 번호 중 지금 문장에 실제로 있는 것만 (문장이 바뀌어 사라진 번호는 지움)
function wrongIdx(c) {
  const w = bWrong[c.id]; if (!w) return [];
  const seg = segments(c), ok = w.filter(i => seg[i] && seg[i].b !== undefined);
  if (ok.length !== w.length) { if (ok.length) bWrong[c.id] = ok; else delete bWrong[c.id]; LS.set('ma_bwrong', bWrong); }
  return ok;
}
function renderBlank() {
  const all = blankCards();
  const units = [...new Set(all.map(c => c.unit || '기타'))];
  if (!units.includes(bUnit)) bUnit = bUnitBySubj[curSubject] && units.includes(bUnitBySubj[curSubject]) ? bUnitBySubj[curSubject] : units[0] || null;
  if (bUnit && bUnitBySubj[curSubject] !== bUnit) { bUnitBySubj[curSubject] = bUnit; LS.set('ma_bunit', bUnitBySubj); }
  const wrongN = u => all.filter(c => (c.unit || '기타') === u && wrongIdx(c).length).length;
  $('bUnits').innerHTML = units.map(u => `<button class="chip ${u === bUnit ? 'on' : ''}" data-u="${esc(u)}">${esc(u)}${wrongN(u) ? ` <span class="wdot">●${wrongN(u)}</span>` : ''}</button>`).join('');
  $('bUnits').querySelectorAll('.chip').forEach(b => b.onclick = () => { bUnit = b.dataset.u; renderBlank(); window.scrollTo(0, 0); });
  const onChip = $('bUnits').querySelector('.on'); if (onChip) $('bUnits').scrollLeft = onChip.offsetLeft - 20;
  let list = all.filter(c => (c.unit || '기타') === bUnit);
  const unitN = list.length;
  if (bLevel === 1) { const f = frameIds(list); list = list.filter(c => f.has(c.id)); }
  document.querySelectorAll('#bLevels .lv').forEach(b => b.classList.toggle('on', +b.dataset.lv === bLevel));
  if ($('bWrongOnly').checked) list = list.filter(c => wrongIdx(c).length);
  const type = $('bMode').value === 'type', hint = $('bHint').checked;
  if (!list.length) {
    $('blankBox').innerHTML = `<p class="muted center" style="padding:30px 0">${all.length ? ($('bWrongOnly').checked ? '이 단원에 틀린 빈칸이 없어요 🎉' : '빈칸 문장이 없어요') : '이 과목에는 아직 빈칸 문장이 없어요.'}</p>`;
    $('bBar').innerHTML = ''; $('bTip').textContent = ''; $('bReset').classList.toggle('hidden', !all.length); return;
  }
  let html = bLevel === 1 && unitN > list.length ? `<p class="muted lvnote">큰 틀: 문장 ${list.length}개 / ${unitN}개 · 나머지 세부 문장은 2단계부터 나와요</p>` : '', topic = null, n = 0;
  list.forEach(c => {
    const core = bLevel < 3 ? new Set(coreBlanks(c)) : null;
    if ((c.topic || '') !== topic) { topic = c.topic || ''; if (topic) html += `<div class="btopic">${esc(topic)}</div>`; }
    const wr = new Set(wrongIdx(c)); // 전에 몰랐던 빈칸은 단계와 상관없이 항상 가려서 다시 물어봄
    html += `<div class="bsent ${wr.size ? 'hasWrong' : ''}" data-id="${esc(c.id)}">` + segments(c).map((x, i) => {
      if (x.t !== undefined) return esc(x.t);
      if (core && !core.has(x.b) && !wr.has(i)) return `<span class="bopen">${esc(x.b)}</span>`;
      n++; const key = `${c.id}-${i}`, st = bState[key] || (wr.has(i) ? 'was' : '');
      const label = hint ? chosung(x.b) : '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'[(n - 1) % 20];
      if (type) {
        const w = Math.max(3.5, x.b.length * 0.95 + 1.2);
        return `<input type="text" class="bin ${st || ''}" data-k="${key}" data-i="${i}" data-a="${esc(x.b)}" style="width:${w}em" placeholder="${esc(label)}" autocomplete="off" autocorrect="off" spellcheck="false">${st === 'no' ? `<span class="bfix">${esc(x.b)}</span>` : ''}`;
      }
      const judge = st === 'shown' ? `<span class="bjudge"><button class="bj ok" data-j="ok" data-k="${key}" data-i="${i}">○ 알았음</button><button class="bj no" data-j="no" data-k="${key}" data-i="${i}">✕ 몰랐음</button></span>` : '';
      return `<button class="bk ${st || ''}" data-k="${key}" data-i="${i}" data-a="${esc(x.b)}">${st && st !== 'was' ? esc(x.b) : esc(label)}</button>${judge}`;
    }).join('') + '</div>';
  });
  $('blankBox').innerHTML = html; $('bReset').classList.remove('hidden');
  updateBlankBar(n, type);
  $('bTip').innerHTML = type ? '빈칸에 답을 쓰고 <b>채점</b>을 누르세요. 띄어쓰기·가운뎃점(·)은 무시해요. 틀린 빈칸은 \'틀린 것만\'으로 다시 볼 수 있어요.'
    : '빈칸을 누르면 답과 <b>○ 알았음 / ✕ 몰랐음</b> 버튼이 나와요. 답을 <b>한 번 더 누르면 다시 가려져요</b>(가린 뒤 또 누르면 다시 고를 수 있어요). 진행 상황은 저장돼서 새로고침해도 이어져요. 몰랐음은 다음에도 <b>빨간 테두리</b>로 다시 물어봐요.';
}
function updateBlankBar(n, type) {
  // 지금 화면에 있는 빈칸만 셈
  const keys = [...document.querySelectorAll('#blankBox [data-k].bk, #blankBox .bin')].map(x => x.dataset.k);
  const ok = keys.filter(k => bState[k] === 'ok').length, no = keys.filter(k => bState[k] === 'no').length, left = n - ok - no;
  $('bBar').innerHTML = `<span class="stat">빈칸 <b>${n}</b> · <span class="okc">○ <b>${ok}</b></span> · <span class="noc">✕ <b>${no}</b></span> · 남음 <b>${left}</b></span>` +
    (bLevel < 3 && n && ok === n ? `<button class="btn small good" id="bNext">다음 단계 →</button>` : '') +
    (type ? `<button class="btn small good" id="bCheck">채점</button>` : `<button class="btn small" id="bShowAll">모두 보기</button>`) +
    `<button class="btn small" id="bHideAll">다시 가리기</button>`;
  if ($('bCheck')) $('bCheck').onclick = checkTyped;
  if ($('bNext')) $('bNext').onclick = () => setLevel(bLevel + 1);
  if ($('bShowAll')) $('bShowAll').onclick = () => { keys.forEach(k => { if (!bState[k]) bState[k] = 'shown'; }); saveBState(); renderBlank(); };
  $('bHideAll').onclick = () => { keys.forEach(k => delete bState[k]); saveBState(); renderBlank(); };
}
function markBlank(cardId, i, wrong) {
  const set = new Set(bWrong[cardId] || []);
  const had = set.size;
  wrong ? set.add(+i) : set.delete(+i);
  if (set.size) bWrong[cardId] = [...set]; else delete bWrong[cardId];
  if (wrong && !had) grade(cardId, false);   // 처음 틀리면 '몰랐던 카드'로
  saveAll();
}
$('blankBox').onclick = e => {
  const j = e.target.closest('.bj'), b = j || e.target.closest('.bk'); if (!b) return;
  const id = b.closest('.bsent').dataset.id, k = b.dataset.k;
  if (j) { bState[k] = j.dataset.j; markBlank(id, j.dataset.i, j.dataset.j === 'no'); } // 알았음 → 몰랐음 기록 지움, 몰랐음 → 기록
  else if (bState[k]) delete bState[k];   // 답이 보이는 빈칸을 한 번 더 누르면 다시 가림 (몰랐던 빈칸은 빨간 테두리로 돌아감)
  else bState[k] = 'shown';                // 가린 빈칸을 누르면 답 + ○/✕ 버튼
  saveBState(); renderBlank();
};
$('blankBox').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.classList.contains('bin')) return;
  e.preventDefault(); const ins = [...document.querySelectorAll('#blankBox .bin')]; const nx = ins[ins.indexOf(e.target) + 1]; nx ? nx.focus() : checkTyped();
});
function checkTyped() {
  const typed = {};
  document.querySelectorAll('#blankBox .bin').forEach(inp => {
    typed[inp.dataset.k] = inp.value;
    if (!inp.value.trim()) return;
    const ok = normAns(inp.value) === normAns(inp.dataset.a);
    bState[inp.dataset.k] = ok ? 'ok' : 'no';
    markBlank(inp.closest('.bsent').dataset.id, inp.dataset.i, !ok);
  });
  saveBState(); renderBlank();
  document.querySelectorAll('#blankBox .bin').forEach(inp => { inp.value = typed[inp.dataset.k] || ''; });
}
['bMode', 'bHint', 'bWrongOnly'].forEach(id => $(id).onchange = () => { LS.set('ma_' + id, $(id).type === 'checkbox' ? $(id).checked : $(id).value); renderBlank(); });
$('bMode').value = LS.get('ma_bMode', 'tap'); $('bHint').checked = LS.get('ma_bHint', false); $('bWrongOnly').checked = LS.get('ma_bWrongOnly', false);
// 처음부터 다시: 이 단원만 / 이 과목 전체의 '몰랐음' 기록과 지금 확인한 표시를 지움
function resetBlanks(whole) {
  const list = blankCards().filter(c => whole || (c.unit || '기타') === bUnit);
  const n = list.filter(c => bWrong[c.id]).length, where = whole ? '전체 단원' : `「${bUnit}」`;
  if (!confirm(`${where} 빈칸을 처음부터 다시 할까요?${n ? `\n몰랐음(빨강) 표시가 있는 문장 ${n}개의 기록이 지워져요.` : ''}`)) return;
  list.forEach(c => delete bWrong[c.id]); saveAll(); clearBState(list);
  if ($('bWrongOnly').checked) { $('bWrongOnly').checked = false; LS.set('ma_bWrongOnly', false); }
  renderBlank(); window.scrollTo(0, 0);
}
$('bResetUnit').onclick = () => resetBlanks(false);
$('bResetAll').onclick = () => resetBlanks(true);
function setLevel(l) { bLevel = l; LS.set('ma_blevel', l); renderBlank(); window.scrollTo(0, 0); }
document.querySelectorAll('#bLevels .lv').forEach(b => b.onclick = () => setLevel(+b.dataset.lv));

/* ===== 걷기 모드 ===== */
// 두 가지 방식: 'story' = 단원·소제목 순서대로 문장을 이야기하듯 읽어 줌 / 'quiz' = 문제 → 잠깐 쉬고 → 정답
let walking = false, wDeck = [], wi = 0, wAct = null, wWake = null, wakeLock = null, koVoice = null;
function pickVoice() { const v = speechSynthesis.getVoices(); koVoice = v.find(x => x.lang === 'ko-KR') || v.find(x => x.lang && x.lang.startsWith('ko')) || null; }
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

// 읽기 좋게 고치기: 기호·번호·날짜 표기를 말로 바꿈
const DIGIT = '영일이삼사오육칠팔구';
function sayable(t) {
  return String(t || '')
    .replace(/12·12/g, '십이 십이').replace(/10·26/g, '십이륙').replace(/10·4/g, '십사').replace(/6·10/g, '육십')   // 자릿수대로 읽으면 어색한 것
    .replace(/(\d{1,2})·(\d{1,2})/g, (m, x, y) => [...(x + y)].map(d => DIGIT[d]).join(''))        // 4·19 → 사일구
    .replace(/(\d{4})\.\s*(\d{1,2})\.(?:\s*(\d{1,2})\.)?/g, (m, y, mo, d) => `${y}년 ${mo}월${d ? ` ${d}일` : ''}`) // 1943. 12. → 1943년 12월
    .replace(/(^|[^\d])(\d{1,2})\.\s*(\d{1,2})\./g, (m, p, mo, d) => `${p}${mo}월 ${d}일`)          // 4. 11. → 4월 11일
    .replace(/(\d)\s*~\s*(\d)/g, '$1에서 $2').replace(/~/g, ' ')
    .replace(/[①-⑳]/g, ', ').replace(/[『』「」“”"‘’']/g, '')
    .replace(/\s*[⇒→]\s*/g, ', 그래서 ').replace(/\s*↔\s*/g, ', 하지만 ')
    .replace(/·/g, ', ').replace(/\s*[:：]\s*/g, ', ').replace(/\s+[—–-]\s+/g, ', ').replace(/\s*—\s*/g, ', ')
    .replace(/\s*\(([^()]*)\)(?=[가-힣])/g, ', $1').replace(/\(\s*/g, ', ').replace(/\s*\)/g, ', ').replace(/[★●•]/g, ' ')
    .replace(/\s+,/g, ',').replace(/,(\s*,)+/g, ',').replace(/,(?=\S)/g, ', ').replace(/,\s*([.?!])/g, '$1').replace(/^\s*,\s*|\s*,\s*$/g, '').replace(/\s+/g, ' ').trim();
}
// 한 번에 너무 길면 끊겨서 문장·쉼표 단위로 나눠 읽음. onend가 안 오는 기기(iOS)도 있어 시간이 지나면 넘어감.
function speakOne(text) {
  return new Promise(res => {
    if (!('speechSynthesis' in window) || !text.trim()) return res();
    let done = false; const fin = () => { if (!done) { done = true; clearTimeout(tm); res(); } };
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR'; if (koVoice) u.voice = koVoice; u.rate = parseFloat($('wRate').value);
    u.onend = u.onerror = fin;
    const tm = setTimeout(fin, 2500 + text.length * 260 / u.rate);
    speechSynthesis.speak(u);
  });
}
async function say(text) {
  const parts = sayable(text).split(/(?<=[.?!])\s+/).flatMap(p => p.length <= 120 ? [p] : p.split(/(?<=,)\s+/));
  for (const p of parts) { if (!walking || wAct) return; await speakOne(p); }
}
// 기다리기: 시간이 지나거나 사용자가 탭·밀기를 하면 끝남
function wait(ms) { return new Promise(res => { const t = setTimeout(() => { wWake = null; res(); }, ms); wWake = () => { clearTimeout(t); wWake = null; res(); }; }); }
function userAct(a) { wAct = a; if ('speechSynthesis' in window) speechSynthesis.cancel(); if (wWake) wWake(); }
const takeAct = () => { const x = wAct; wAct = null; return x; };
const wMode = () => $('wMode').value;
function wShow(meta, q, a, exp, refC, status) {
  $('wMeta').textContent = meta; $('wQ').innerHTML = q; $('wA').textContent = a || ''; $('wExp').textContent = exp ? '💡 ' + exp : '';
  $('wRef').innerHTML = refC ? refHtml(refC) : ''; $('wStatus').textContent = status || '';
}
const unitTitle = u => String(u || '').replace(/^[\d-]+\s*/, '');

async function storyLoop() {
  const stopAtCore = $('wCoreStop').checked, pause = parseInt($('wPause').value) * 1000;
  const STATUS = '탭: 잠깐 멈춤 · ← 밀기: 다시 듣기 · → 밀기: 다음';
  let lastU = wi > 0 ? wDeck[wi - 1].unit : null, lastT = wi > 0 ? wDeck[wi - 1].topic : null;
  while (walking && wi < wDeck.length) {
    const c = wDeck[wi], meta = `${wi + 1}/${wDeck.length} · ${[c.unit, c.topic].filter(Boolean).join(' · ')}`;
    const core = coreBlanks(c), mark = s => segments(c).map(x => x.t !== undefined ? esc(x.t) : core.includes(x.b) ? `<mark>${esc(x.b)}</mark>` : esc(x.b)).join('') || esc(s);
    if (c.unit !== lastU) { wShow(meta, esc(unitTitle(c.unit) || c.unit), '', '', null, STATUS); await say(unitTitle(c.unit) + '.'); if (!wAct) await wait(600); }
    if (walking && !wAct && c.topic && c.topic !== lastT && c.topic !== unitTitle(c.unit)) { wShow(meta, esc(c.topic), '', '', null, STATUS); await say(c.topic + '.'); if (!wAct) await wait(400); }
    lastU = c.unit; lastT = c.topic;
    if (walking && !wAct) {
      const text = c.sentence || `${c.q} ${c.a}`;
      if (stopAtCore && c.sentence && core.length) {
        const masked = segments(c).map(x => x.t !== undefined ? esc(x.t) : core.includes(x.b) ? '<span class="wgap">？</span>' : esc(x.b)).join('');
        wShow(meta, masked, '', '', null, '빈칸에 들어갈 말을 떠올려 보세요 · ' + STATUS);
        await say(segments(c).map(x => x.t !== undefined ? x.t : core.includes(x.b) ? ', 무엇, ' : x.b).join(''));
        if (!wAct) await wait(pause);
        if (!wAct) { wShow(meta, mark(text), '', c.exp, c, STATUS); await say(core.join(', ') + '.'); if (!wAct) await wait(500); }
      } else {
        wShow(meta, mark(text), '', c.exp, c, STATUS);
        await say(text);
      }
      if (walking && !wAct && $('wReadExp').checked && c.exp) { await wait(300); await say(c.exp); }
      if (walking && !wAct) await wait(900);
    }
    if (!walking) return;
    const act = takeAct();
    if (act === 'tap') { $('wStatus').textContent = '⏸ 멈춤 — 탭하면 다시 들어요'; await new Promise(r => { wWake = () => { wWake = null; r(); }; }); takeAct(); continue; } // 멈춘 문장부터 다시
    if (act === 'left') { lastT = null; continue; }   // 같은 문장 다시
    wi++;
  }
  if (walking) { wShow('', '끝! 수고했어요 🎉', '', '', null, ''); await say('끝났어요. 수고했어요.'); }
}

async function quizLoop() {
  const pause = parseInt($('wPause').value) * 1000;
  while (walking && wi < wDeck.length) {
    const c = wDeck[wi], meta = `${wi + 1}/${wDeck.length} · ${[c.subject, c.unit].filter(Boolean).join(' · ')}`;
    const showA = $('wShowA').checked; // 답 같이 보기
    const reveal = () => wShow(meta, esc(c.q), c.a, c.exp, c, '정답 — 탭: 알았다 / ← 밀기: 몰랐다');
    if (showA) reveal(); else wShow(meta, esc(c.q), '', '', null, '문제');
    await say(c.q);
    if (walking && !wAct) await wait(pause);
    if (!walking) return;
    reveal();
    if (!wAct) { await say('정답, ' + c.a); if ($('wReadExp').checked && c.exp && !wAct) { await wait(300); await say(c.exp); } if (walking && !wAct) await wait(5000); }
    if (!walking) return;
    const act = takeAct();
    if (act === 'tap') grade(c.id, true);
    else if (act === 'left') { grade(c.id, false); await say('다시 볼게요'); }
    wi++;
  }
  if (walking) { wShow('', '끝! 수고했어요 🎉', '', '', null, ''); await say('끝났어요. 수고했어요.'); }
}
function wSyncUI() {
  const story = wMode() === 'story';
  $('wScope').classList.toggle('hidden', story); $('wShowA').closest('label').classList.toggle('hidden', story);
  $('wCoreStop').closest('label').classList.toggle('hidden', !story);
  $('wHelp').textContent = story
    ? '단원 → 소제목 → 문장 순서로 이야기하듯 읽어 줘요. 탭 = 잠깐 멈춤 · ← 밀기 = 다시 듣기 · → 밀기 = 다음 문장. 화면이 꺼지면 음성이 멈추니 켜둔 채로 쓰세요.'
    : '문제를 듣고 떠올린 뒤 정답을 들어요. 탭 = 알았다 · ← 밀기 = 몰랐다 · 아무것도 안 하면 다음 카드로 넘어가요.';
}
$('wMode').value = LS.get('ma_wmode', 'story');
$('wCoreStop').checked = LS.get('ma_wcorestop', false);
$('wMode').onchange = () => { LS.set('ma_wmode', wMode()); wSyncUI(); };
$('wCoreStop').onchange = () => LS.set('ma_wcorestop', $('wCoreStop').checked);
wSyncUI();
$('wStart').onclick = async () => {
  const story = wMode() === 'story';
  const list = filterCards($('wSubject').value, story ? 'all' : $('wScope').value).filter(c => inPart(c, $('wPart').value));
  wDeck = story ? list.sort(byOrder) : shuffle(list);
  if (!wDeck.length) { alert('볼 카드가 없어요. 범위를 바꿔 보세요.'); return; }
  wi = 0; wAct = null; walking = true; $('walkScreen').classList.remove('hidden');
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch { }
  if ('speechSynthesis' in window) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(' ')); } // iOS: 첫 탭에서 음성 잠금 해제
  story ? storyLoop() : quizLoop();
};
function stopWalk() {
  walking = false; userAct('stop');
  if (wakeLock) { wakeLock.release().catch(() => { }); wakeLock = null; }
  $('walkScreen').classList.add('hidden'); refreshCommon();
}
$('wShowA').onchange = () => LS.set('ma_wshowa', $('wShowA').checked);
$('wStop').onclick = e => { e.stopPropagation(); stopWalk(); };
let tx = 0, ty = 0;
$('walkScreen').addEventListener('touchstart', e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
$('walkScreen').addEventListener('touchend', e => {
  if (e.target.id === 'wStop') return;
  const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
  if (dx < -60 && Math.abs(dx) > Math.abs(dy)) userAct('left');
  else if (dx > 60 && Math.abs(dx) > Math.abs(dy)) userAct('right');
  else if (Math.abs(dx) < 15 && Math.abs(dy) < 15) userAct('tap');
  e.preventDefault();
});
$('walkScreen').addEventListener('click', e => { if (e.target.id !== 'wStop' && !('ontouchstart' in window)) userAct('tap'); });
document.addEventListener('keydown', e => { if (!walking) return; if (e.key === 'ArrowLeft') userAct('left'); else if (e.key === 'ArrowRight') userAct('right'); else if (e.key === ' ') { e.preventDefault(); userAct('tap'); } });
document.addEventListener('visibilitychange', async () => { if (walking && document.visibilityState === 'visible' && 'wakeLock' in navigator) { try { wakeLock = await navigator.wakeLock.request('screen'); } catch { } } });

/* ===== 검수 ===== */
function upsert(c) { localCards[c.id] = c; saveAll(); }
function renderReview() {
  const f = $('rFilter').value;
  const list = allCards().filter(c => f === 'all' || c.status !== '확정');
  $('reviewList').innerHTML = list.length ? list.map(c => `
    <div class="rcard" data-id="${esc(c.id)}">
      <div class="tag">${esc(c.status || '검수대기')} · ${esc(c.subject)} · ${esc(c.unit)} · ${esc(c.lessonDate || '')} · ${esc(c.source || '')}</div>
      <label>문제</label><input type="text" data-k="q" value="${esc(c.q)}">
      <label>답</label><input type="text" data-k="a" value="${esc(c.a)}">
      <label>해설 (선택)</label><textarea data-k="exp" rows="3">${esc(c.exp || '')}</textarea>
      <label>원문 문장 (빈칸 학습지용)</label><input type="text" data-k="sentence" value="${esc(c.sentence || '')}">
      <label>빈칸 키워드 (쉼표로 구분)</label><input type="text" data-k="blanks" value="${esc((c.blanks || []).join(', '))}">
      <div class="row">
        <button class="btn small good" data-act="ok">확정</button>
        <button class="btn small" data-act="save">수정 저장</button>
        <button class="btn small bad" data-act="del">삭제</button>
      </div>
    </div>`).join('') : '<p class="muted">검수할 카드가 없어요.</p>';
}
function readEdit(box, c) {
  box.querySelectorAll('[data-k]').forEach(i => {
    c[i.dataset.k] = i.dataset.k === 'blanks' ? i.value.split(',').map(s => s.trim()).filter(Boolean) : i.value.trim();
  });
  return c;
}
$('reviewList').onclick = e => {
  const act = e.target.dataset.act; if (!act) return;
  const box = e.target.closest('.rcard'), id = box.dataset.id;
  const c = { ...allCards().find(x => x.id === id) };
  if (act === 'del') { if (!confirm('이 카드를 삭제할까요?')) return; deleted.push(id); delete localCards[id]; saveAll(); }
  else { readEdit(box, c); if (act === 'ok') c.status = '확정'; upsert(c); }
  renderReview(); refreshCommon();
};
$('rFilter').onchange = renderReview;
$('rConfirmAll').onclick = () => {
  if (!confirm('보이는 카드를 모두 확정할까요? 원본과 비교했는지 확인하세요.')) return;
  document.querySelectorAll('.rcard').forEach(box => { const c = { ...allCards().find(x => x.id === box.dataset.id) }; readEdit(box, c); c.status = '확정'; upsert(c); });
  renderReview(); refreshCommon();
};

/* ===== 카드 추가 ===== */
$('pasteAdd').onclick = () => {
  let txt = $('pasteBox').value.trim().replace(/^```(json)?/i, '').replace(/```$/, '').trim();
  let arr;
  let sums = [];
  try {
    const d = JSON.parse(txt);
    if (Array.isArray(d)) arr = d;
    else if (d.cards || d.summary || d.summaries) { arr = d.cards || []; sums = d.summaries || (d.summary ? [d.summary] : []); }
    else arr = [d];
  }
  catch { $('pasteMsg').textContent = '❌ JSON 형식이 아니에요. AI에게 "JSON 배열로만 다시 출력해줘"라고 요청하세요.'; return; }
  let n = 0;
  arr.forEach((c, i) => {
    if (!c.q || !c.a) return;
    c.id = c.id || `c-${Date.now()}-${i}`;
    if (allCards().some(x => x.id === c.id)) c.id += '-' + Math.random().toString(36).slice(2, 6);
    c.status = c.status === '확정' ? '확정' : '검수대기';
    c.lessonDate = c.lessonDate || today();
    c.blanks = Array.isArray(c.blanks) ? c.blanks : [];
    if (typeof c.order === 'number') c.order += Date.now() / 1000 | 0; // 새로 붙인 묶음은 기존 카드 뒤에 오게
    deleted = deleted.filter(d => d !== c.id);
    upsert(c); n++;
  });
  let m = 0;
  sums.forEach((s, i) => {
    if (!s || !s.body) return;
    s.id = s.id || `s-${Date.now()}-${i}`; s.lessonDate = s.lessonDate || today();
    s.subject = s.subject || arr[0]?.subject || ''; s.unit = s.unit || arr[0]?.unit || '';
    s.title = s.title || [s.subject, s.unit, s.lessonDate].filter(Boolean).join(' · ');
    delSums = delSums.filter(d => d !== s.id); localSums[s.id] = s; m++;
  });
  saveAll();
  $('pasteMsg').textContent = `✅ 요약본 ${m}개 · 카드 ${n}개 추가됨 → 카드는 '검수' 탭에서 확인 후 확정하세요.`;
  $('pasteBox').value = ''; refreshCommon();
};

// 외울 부분의 표시 기준은 매번 다름 (빨간 밑줄, 형광펜, 별표 등) → 입력한 기준을 요청문에 넣음
function buildPrompt(rule) {
  rule = (rule || '').trim();
  const pick = rule
    ? `- ★ 포함 기준: "${rule}" 부분만 사용해. 기준에 해당하지 않는 본문·사진 설명·탐구 활동은 빼.`
    : `- ★ 포함 기준: 사진 속에 표시(밑줄·형광펜·별표·동그라미·손글씨 등)된 부분만 사용해. 어떤 표시를 기준으로 삼았는지 맨 앞 "rule"에 적어. 표시가 전혀 없으면 핵심 내용 위주로.`;
  const tag = rule || '표시한 부분';
  return `첨부한 교과서·필기 사진으로 암기장 데이터를 만들어줘.
- 과목: 한국사 / 단원: "03-1 4·19 혁명"처럼 번호+제목 / 쪽: p.○~○ / 수업일: YYYY-MM-DD
${pick}
- 사진에 없는 내용은 절대 추가하지 마. 글씨가 안 보이면 "판독불가".

[cards] 기준에 해당하는 문장 하나 = 카드 하나, 교과서 순서대로
- topic: 그 문장이 있는 교과서 소제목 (예: "3·15 부정 선거를 자행하다")
- sentence: 해당 문장을 한 문장으로 (표시 앞뒤 몇 글자는 이어 써도 됨, 내용은 원문 그대로)
- blanks: sentence 안에 글자 그대로 들어 있는 핵심어 1~4개 (사건명·인물·연도·제도 이름 우선)
- q: 걸으면서 들어도 이해되는 짧은 질문, a: 짧은 답
- exp: 사진 속 보충 설명(각주·사진 설명·손글씨 메모)이 있을 때만 1~2문장, 없으면 ""
- order: 1부터 순서대로 번호

[summary] 단원 요약: body는 "## 소제목" 아래 "- 문장" 형식, 줄바꿈은 \n

출력은 아래 JSON 하나로만, 설명 없이:
{"rule":"${tag}","summary":{"subject":"","unit":"","lessonDate":"","title":"","body":"## 소제목\n- 문장","source":"교과서 p.○ (${tag})"},
 "cards":[{"subject":"","unit":"","topic":"","order":1,"lessonDate":"","q":"","a":"","exp":"","sentence":"","blanks":[""],"source":"교과서 p.○ (${tag})","status":"검수대기"}]}`;
}
$('markRule').value = LS.get('ma_markrule', '');
const refreshPrompt = () => { LS.set('ma_markrule', $('markRule').value); $('promptBox').value = buildPrompt($('markRule').value); };
$('markRule').oninput = refreshPrompt; refreshPrompt();
$('copyPrompt').onclick = async () => { const t = buildPrompt($('markRule').value); try { await navigator.clipboard.writeText(t); alert('복사됨'); } catch { $('promptBox').select(); document.execCommand('copy'); } };

/* ===== 백업 ===== */
function download(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('exportBtn').onclick = () => download(`암기장-백업-${today()}.json`, { localCards, deleted, prog, stars, localSums, delSums });
$('exportSums').onclick = () => download('summaries.json', allSums());
$('exportCards').onclick = () => download('cards.json', confirmed());
$('importFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    Object.assign(localCards, d.localCards || {});
    deleted = [...new Set([...deleted, ...(d.deleted || [])])];
    Object.assign(localSums, d.localSums || {}); delSums = [...new Set([...delSums, ...(d.delSums || [])])]; stars = [...new Set([...stars, ...(d.stars || [])])];
    for (const [id, p] of Object.entries(d.prog || {})) if (!prog[id] || (p.due || 0) > (prog[id].due || 0)) prog[id] = p;
    saveAll(); refreshCommon(); alert('가져오기 완료');
  } catch { alert('백업 파일을 읽지 못했어요'); }
  e.target.value = '';
};

/* ===== 요약본 ===== */
function mdLite(t) {
  const out = []; let ul = false;
  String(t || '').split('\n').forEach(l => {
    const s = l.trim();
    if (/^[-•*]\s+/.test(s)) { if (!ul) { out.push('<ul>'); ul = true; } out.push('<li>' + esc(s.replace(/^[-•*]\s+/, '')) + '</li>'); return; }
    if (ul) { out.push('</ul>'); ul = false; }
    if (/^#{1,4}\s+/.test(s)) out.push('<h4>' + esc(s.replace(/^#+\s+/, '')) + '</h4>');
    else if (s) out.push('<p>' + esc(s) + '</p>');
  });
  if (ul) out.push('</ul>');
  return out.join('').replace(/★/g, '<b>★</b>');
}
// kind: 'note' = 사진 속 손글씨 필기만 모은 요약. 필기 요약이 있는 과목에서만 '전체 요약 / 필기만' 칩이 보임.
let mKind = 'sum';
function renderSums() {
  const s = $('mSubject').value;
  const mine = allSums().filter(x => !s || s === '*' || x.subject === s);
  const hasNote = mine.some(x => x.kind === 'note');
  if (!hasNote) mKind = 'sum';
  $('mKinds').innerHTML = hasNote ? [['sum', '전체 요약'], ['note', '✏️ 필기만']].map(([v, l]) => `<button class="chip ${v === mKind ? 'on' : ''}" data-k="${v}">${l}</button>`).join('') : '';
  $('mKinds').querySelectorAll('.chip').forEach(b => b.onclick = () => { mKind = b.dataset.k; renderSums(); });
  const list = mine.filter(x => (x.kind === 'note') === (mKind === 'note')).sort((a, b) => mKind === 'note' ? (a.unit || '').localeCompare(b.unit || '') : 0);
  $('sumList').innerHTML = list.length ? list.map(x => `
    <details class="scard" data-id="${esc(x.id)}" ${mKind === 'note' ? 'open' : ''}>
      <summary><label onclick="event.stopPropagation()"><input type="checkbox" class="mpick"></label> ${esc(x.title || x.unit || '요약')}
        <div class="smeta">${esc([x.subject, x.unit, x.lessonDate, x.source].filter(Boolean).join(' · '))}</div></summary>
      <div class="sbody">${mdLite(x.body)}</div>
      <div class="row"><button class="btn small" data-act="edit">수정</button><button class="btn small bad" data-act="del">삭제</button></div>
      <div class="sedit hidden">
        <input type="text" data-k="title" value="${esc(x.title || '')}" style="width:100%" placeholder="제목">
        <textarea data-k="body" rows="12">${esc(x.body || '')}</textarea>
        <div class="row"><button class="btn small good" data-act="save">저장</button></div>
      </div>
    </details>`).join('') : '<p class="muted">아직 요약본이 없어요. "+ 요약 직접 쓰기"를 누르세요.</p>';
}
$('mSubject').onchange = renderSums;
$('sumList').onclick = e => {
  const act = e.target.dataset.act; if (!act) return;
  const box = e.target.closest('.scard'), id = box.dataset.id;
  const x = { ...allSums().find(v => v.id === id) };
  if (act === 'edit') { box.querySelector('.sedit').classList.toggle('hidden'); return; }
  if (act === 'del') { if (!confirm('이 요약본을 삭제할까요?')) return; delSums.push(id); delete localSums[id]; }
  if (act === 'save') { box.querySelectorAll('.sedit [data-k]').forEach(i => x[i.dataset.k] = i.value); localSums[id] = x; }
  saveAll(); renderSums();
};
$('mNew').onclick = () => {
  const subj = prompt('과목?', $('mSubject').value !== '*' ? $('mSubject').value : ''); if (subj === null) return;
  const unit = prompt('단원?', '') ?? '';
  const id = 's-' + Date.now();
  localSums[id] = { id, subject: subj, unit, lessonDate: today(), title: [subj, unit, today()].filter(Boolean).join(' · '), body: '## 소제목\n- 내용' };
  saveAll(); refreshCommon(); renderSums();
  const box = document.querySelector(`.scard[data-id="${id}"]`); if (box) { box.open = true; box.querySelector('.sedit').classList.remove('hidden'); }
};
$('mPrint').onclick = () => {
  let ids = [...document.querySelectorAll('.scard')].filter(b => b.querySelector('.mpick').checked).map(b => b.dataset.id);
  if (!ids.length) { if (!confirm('체크한 요약이 없어요. 보이는 요약을 모두 저장할까요?')) return; ids = [...document.querySelectorAll('.scard')].map(b => b.dataset.id); }
  const list = allSums().filter(x => ids.includes(x.id)).reverse();
  if (!list.length) return;
  $('sheet').innerHTML = `<div class="page"><div class="ph"><h3>수업 총 요약본</h3><div class="info">${list.length}개 수업 · 출력 ${today()}</div></div>` +
    list.map(x => `<div class="sumsec"><h3>${esc(x.title || x.unit)}</h3><div class="info" style="font-size:8.5pt;color:#555">${esc([x.subject, x.unit, x.lessonDate, x.source].filter(Boolean).join(' · '))}</div><div class="sbody">${mdLite(x.body)}</div></div>`).join('') + '</div>';
  $('sheet').classList.add('show'); setTimeout(() => window.print(), 100);
};

/* ===== 사료 ===== */
// data/sources.json: {id, subject, unit, title, text, cite, a, exp}. 맞히기 모드에서는 제목·정답을 가리고 사료만 보여 줌.
let baseSrcs = [], srcWrong = LS.get('ma_srcwrong', []), srcUnit = '*', srcOpen = {}, srcOrder = null;
function renderSrc() {
  const sj = curSubject && curSubject !== '*' ? curSubject : null;
  const all = baseSrcs.filter(s => !sj || s.subject === sj).sort(byOrder);
  const units = [...new Set(all.map(s => s.unit || '기타'))];
  if (srcUnit !== '*' && !units.includes(srcUnit)) srcUnit = '*';
  $('srcUnits').innerHTML = [['*', '전체']].concat(units.map(u => [u, u])).map(([v, l]) => `<button class="chip ${v === srcUnit ? 'on' : ''}" data-u="${esc(v)}">${esc(l)}</button>`).join('');
  $('srcUnits').querySelectorAll('.chip').forEach(b => b.onclick = () => { srcUnit = b.dataset.u; srcOpen = {}; srcOrder = null; renderSrc(); });
  let list = all.filter(s => srcUnit === '*' || (s.unit || '기타') === srcUnit);
  if ($('srcWrongOnly').checked) list = list.filter(s => srcWrong.includes(s.id));
  const quiz = $('srcMode').value === 'quiz';
  if (quiz && $('srcShuffle').checked) {
    if (!srcOrder) srcOrder = shuffle(list.map(s => s.id));
    list = list.slice().sort((x, y) => srcOrder.indexOf(x.id) - srcOrder.indexOf(y.id));
  }
  $('srcList').innerHTML = list.length ? list.map((s, i) => {
    const open = !quiz || srcOpen[s.id], st = srcOpen[s.id];
    return `<div class="src ${srcWrong.includes(s.id) ? 'hasWrong' : ''}" data-id="${esc(s.id)}">
      <div class="srch">${quiz && !open ? `사료 ${i + 1}` : `${esc(s.title || '사료')}<small>${esc(s.unit || '')}</small>`}</div>
      <div class="srct">${esc(s.text)}</div>
      ${s.cite && !(quiz && !open && /기출/.test(s.title || '')) ? `<div class="srcc">- ${esc(s.cite)} -</div>` : ''}
      ${open ? `<div class="srca">→ ${esc(s.a)}</div>${s.exp ? `<div class="srce">💡 ${esc(s.exp)}</div>` : ''}` : `<button class="btn small" data-act="show">무엇에 대한 사료일까? (탭해서 정답 보기)</button>`}
      ${quiz && open ? `<div class="row"><button class="btn small bad ${st === 'no' ? 'on' : ''}" data-act="no">몰랐다</button><button class="btn small good ${st === 'ok' ? 'on' : ''}" data-act="ok">알았다</button></div>` : ''}
    </div>`;
  }).join('') : `<p class="muted center" style="padding:30px 0">${all.length ? '여기에 해당하는 사료가 없어요 🎉' : '이 과목에는 아직 사료가 없어요.'}</p>`;
  $('srcTip').textContent = quiz ? '사료를 읽고 무엇에 대한 것인지 떠올린 뒤 탭해서 확인하세요. \'몰랐다\'를 누른 사료는 \'틀린 것만\'에 모여요.' : '사료와 정답·해설을 함께 보는 모드예요.';
}
$('srcList').onclick = e => {
  const act = e.target.dataset.act; if (!act) return;
  const id = e.target.closest('.src').dataset.id;
  if (act === 'show') srcOpen[id] = 'shown';
  else { srcOpen[id] = act; srcWrong = act === 'no' ? [...new Set([...srcWrong, id])] : srcWrong.filter(x => x !== id); LS.set('ma_srcwrong', srcWrong); }
  renderSrc();
};
['srcMode', 'srcShuffle', 'srcWrongOnly'].forEach(id => $(id).onchange = () => { srcOpen = {}; srcOrder = null; renderSrc(); });

/* ===== 원문·해석 ===== */
// data/texts.json: {id, subject, unit, title, author, note, source, parts: [{name, lines: [[원문, 해석, 풀이·필기]]}]}
let baseTxts = [], txtCur = null, txtOpen = {};
function renderTxt() {
  const sj = curSubject && curSubject !== '*' ? curSubject : null;
  const all = baseTxts.filter(t => !sj || t.subject === sj).sort(byOrder);
  if (!all.some(t => t.id === txtCur)) txtCur = all[0]?.id || null;
  $('txtWorks').innerHTML = all.map(t => `<button class="chip ${t.id === txtCur ? 'on' : ''}" data-id="${esc(t.id)}">${esc(t.title)}</button>`).join('');
  $('txtWorks').querySelectorAll('.chip').forEach(b => b.onclick = () => { txtCur = b.dataset.id; txtOpen = {}; renderTxt(); window.scrollTo(0, 0); });
  const onChip = $('txtWorks').querySelector('.on'); if (onChip) $('txtWorks').scrollLeft = onChip.offsetLeft - 20;
  const t = all.find(x => x.id === txtCur);
  if (!t) { $('txtBox').innerHTML = '<p class="muted center" style="padding:30px 0">이 과목에는 아직 원문이 없어요.</p>'; $('txtTip').textContent = ''; return; }
  const showT = $('txtTrans').checked, showN = $('txtNote').checked;
  const hasT = t.parts.some(p => p.lines.some(l => l[1]));
  let n = 0;
  $('txtBox').innerHTML = `<div class="txth"><b>${esc(t.title)}</b><small>${esc([t.author, t.source].filter(Boolean).join(' · '))}</small>${t.note ? `<small>${esc(t.note)}</small>` : ''}</div>` +
    t.parts.map(p => (p.name ? `<div class="btopic">${esc(p.name)}</div>` : '') + '<div class="txt">' + p.lines.map(([o, tr, note]) => {
      n++; const open = showT || txtOpen[n];
      return `<div class="tline ${tr && !showT ? 'tap' : ''}" data-n="${n}"><span class="tn">${n}</span><div><div class="ro">${esc(o)}</div>${tr && open ? `<div class="rt">${esc(tr)}</div>` : ''}${note && showN ? `<div class="tnote">${esc(note)}</div>` : ''}</div></div>`;
    }).join('') + '</div>').join('');
  $('txtTip').textContent = !hasT ? '' : showT ? '\'해석 보기\'를 끄면 원문만 보고 뜻을 떠올린 뒤, 행을 눌러 해석을 확인할 수 있어요.' : '행을 누르면 그 행의 해석이 보여요.';
}
$('txtBox').onclick = e => { const l = e.target.closest('.tline.tap'); if (!l) return; txtOpen[l.dataset.n] = !txtOpen[l.dataset.n]; renderTxt(); };
['txtTrans', 'txtNote'].forEach(id => $(id).onchange = () => { txtOpen = {}; renderTxt(); });

/* ===== 마인드맵 ===== */
// 가지는 카드 데이터에서 자동으로: 과목 → 대단원 → 단원 → 소제목 → 문장 → 해설·확인 문제 (+ 단원별 사료).
// data/mindmap.json 은 뼈대만: parts = 대단원 제목, flows = 단원별 '한눈에 보는 흐름' 핵심어 (tools/mindmap_history.py)
let baseMaps = {}, mm = null, mmDepth = LS.get('ma_mmdepth', {});
function mmTree() {
  const sj = curSubject, cfg = baseMaps[sj] || {}, flows = cfg.flows || {}, partName = cfg.parts || {};
  const cards = filterCards(sj, 'all').sort(byOrder);
  const srcs = baseSrcs.filter(s => s.subject === sj).sort(byOrder);
  const uniq = a => [...new Set(a)];
  const leaf = c => {
    const core = coreBlanks(c);
    return {
      id: 'c:' + c.id, cls: 'txt', mark: c.exp ? '💡' : '',
      html: segments(c).map(x => x.t !== undefined ? esc(x.t) : core.includes(x.b) ? `<mark>${esc(x.b)}</mark>` : `<u>${esc(x.b)}</u>`).join('') || esc(c.sentence || c.q),
      body: (c.exp ? `<p><span class="mm-k">해설·필기</span>${esc(c.exp)}</p>` : '') + `<p><span class="mm-k">확인</span>${esc(c.q)} <b>→ ${esc(c.a)}</b></p>` + refHtml(c)
    };
  };
  const unitNode = u => {
    const cs = cards.filter(c => (c.unit || '기타') === u), code = u.split(' ')[0], title = unitTitle(u) || u, flow = flows[code];
    const topics = uniq(cs.map(c => c.topic || ''));
    const flat = topics.length === 1 && (!topics[0] || topics[0] === title); // 소제목이 단원 제목과 같으면 한 단계 건너뜀
    const us = srcs.filter(s => s.unit === u);
    return {
      id: 'u:' + u, cls: 'mid', tag: code !== u ? code : '', label: title, count: cs.length,
      sep: flow ? flow.sep : '→',
      chain: flow ? flow.items.map(it => { const [t, f] = Array.isArray(it) ? it : [it, it], hit = cs.find(c => (c.sentence || '').includes(f)); return { t, to: hit && 'c:' + hit.id }; })
        : flat ? [] : topics.map(t => ({ t, to: 't:' + u + '|' + t })),
      children: flat ? cs.map(leaf) : topics.map(t => {
        const ts = cs.filter(c => (c.topic || '') === t);
        return { id: 't:' + u + '|' + t, cls: 'sm', label: t || '기타', count: ts.length, sub: uniq(ts.flatMap(coreBlanks)).slice(0, 7).join(' · '), children: ts.map(leaf) };
      }),
      extra: us.length ? [{
        id: 'sg:' + u, cls: 'sm', label: '사료', count: us.length, sub: us.map(s => s.title).join(' · '),
        children: us.map(s => ({
          id: 's:' + s.id, cls: 'txt', label: s.title,
          body: `<p class="mm-pre">${esc(s.text)}</p>${s.cite ? `<p><span class="mm-k">- ${esc(s.cite)} -</span></p>` : ''}<p><b>→ ${esc(s.a)}</b></p>${s.exp ? `<p>💡 ${esc(s.exp)}</p>` : ''}`
        }))
      }] : []
    };
  };
  const units = uniq(cards.map(c => c.unit || '기타'));
  const children = uniq(units.map(unitPart)).flatMap(p => {
    const us = units.filter(u => unitPart(u) === p);
    if (us.length === 1 && !partName[p]) return [Object.assign(unitNode(us[0]), { cls: 'big' })]; // 대단원 제목이 없고 단원이 하나면 바로 단원
    return [{
      id: 'p:' + p, cls: 'big', tag: p, label: partName[p] || '', count: cards.filter(c => unitPart(c.unit) === p).length,
      chain: us.map(u => ({ t: unitTitle(u) || u, to: 'u:' + u })), children: us.map(unitNode)
    }];
  });
  return { id: 'r:' + sj, label: sj, count: `카드 ${cards.length}`, children };
}
function mmSyncLevels() { document.querySelectorAll('#mmLevels .lv').forEach(b => b.classList.toggle('on', +b.dataset.d === mmDepth[curSubject])); }
function renderMM() {
  if (!baseMaps[curSubject]) { $('mmBox').innerHTML = '<p class="muted center" style="padding:30px 0">이 과목에는 아직 마인드맵이 없어요.</p>'; return; }
  if (!mm) mm = MindMap($('mmBox'), { onToggle: () => { delete mmDepth[curSubject]; LS.set('ma_mmdepth', mmDepth); mmSyncLevels(); } });
  if (!LS.get('ma_mm_' + curSubject, null) && !mmDepth[curSubject]) mmDepth[curSubject] = 2; // 처음엔 단원과 흐름까지
  mm.render(mmTree(), 'ma_mm_' + curSubject, 2);
  mmSyncLevels();
}
document.querySelectorAll('#mmLevels .lv').forEach(b => b.onclick = () => {
  if (!mm) return;
  mmDepth[curSubject] = +b.dataset.d; LS.set('ma_mmdepth', mmDepth); mm.expandTo(+b.dataset.d, +b.dataset.d >= 5); mmSyncLevels();
});

/* ===== 채점 표시 (4지선다 · 헷갈리는 짝 공통) =====
   맞고 틀린 것을 네 곳에 같은 모양으로 보인다: 맨 위 문제마다 한 칸(.oxrow) / 문제 옆 큰 ○✕(.pmark) / 보기의 '○ 정답 · ✕ 내 답'(.ptag) / 탭 위에 붙는 결과 칸(.pres).
   색만으로 알리지 않고 기호와 글을 늘 함께 쓴다. r = 진행 중인 묶음(qRound·pRound), n = 지금까지 푼 문제 수 */
const oxMark = ok => `<svg viewBox="0 0 24 24" aria-hidden="true">${ok ? '<circle cx="12" cy="12" r="8.5"/>' : '<path d="M5.5 5.5l13 13M18.5 5.5l-13 13"/>'}</svg>`;
const oxRow = (r, n, now) => `<div class="oxrow" style="--n:${Math.min(20, Math.max(10, r.ids.length))}" aria-hidden="true">${r.ids.map((id, i) => {
  if (i >= n) return `<i${i === now ? ' class="now"' : ''}></i>`;
  const ok = !r.wrong.includes(id);
  return `<i class="${ok ? 'ok' : 'no'}">${oxMark(ok)}</i>`;
}).join('')}</div>`;
const ansLine = (ok, text) => `<span class="pans ${ok ? 'ok' : 'no'}">${oxMark(ok)}<b>${ok ? '정답' : '내 답'}</b><span>${esc(text)}</span></span>`;
// 채점한 뒤에 부른다. o = { ok, right·mine: 정답·내 답 보기 단추, sub: 틀렸을 때 덧붙일 말, answer: 결과 칸에 적을 정답, next: 다음으로 }
function showResult(area, r, n, o) {
  const card = area.querySelector('.pcard');
  card.classList.add(o.ok ? 'is-ok' : 'is-no');
  card.querySelector('.pmark').innerHTML = oxMark(o.ok);
  card.querySelector('.oxrow').outerHTML = oxRow(r, n, -1);
  card.querySelector('.oxrow').children[n - 1].classList.add('fresh');
  card.querySelector('.pmeta span:last-child').textContent = '맞힘 ' + r.score;
  card.querySelectorAll('.popt').forEach(b => {
    const k = b === o.right ? 'right' : b === o.mine ? 'wrong' : 'off';
    b.disabled = true; b.classList.add(k);
    if (k !== 'off') b.insertAdjacentHTML('beforeend', `<span class="ptag">${oxMark(k === 'right')}${k === 'right' ? '정답' : '내 답'}</span>`);
  });
  let run = 0;   // 이어서 맞힌 개수
  while (run < n && !r.wrong.includes(r.ids[n - 1 - run])) run++;
  const sub = o.ok ? (run >= 3 ? `${run}개 연속!` : `${n}문제 중 ${r.score}개 맞힘`) : o.sub;
  area.insertAdjacentHTML('beforeend', `<div class="pres ${o.ok ? 'ok' : 'no'}">
    <div class="phead" id="${area.id}Say">${oxMark(o.ok)}<div><strong>${o.ok ? '맞았어요!' : '틀렸어요'}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>
    <button class="btn pnext" aria-describedby="${area.id}Say${o.ok ? '' : ` ${area.id}Ans`}">${n >= r.ids.length ? '결과 보기' : '다음'}</button>
    ${o.ok ? '' : `<p class="panswer" id="${area.id}Ans"><span>정답</span><b>${esc(o.answer)}</b></p>`}</div>`);
  const bar = area.lastElementChild, next = bar.querySelector('.pnext');
  next.onclick = () => { o.next(); window.scrollTo({ top: 0 }); };
  next.focus({ preventScroll: true });   // 화면을 읽어 주는 기능이 결과를 읽게 한다
  if (!o.right) return;   // 풀던 중에 카드 내용이 바뀌면 저장해 둔 보기에 정답이 없을 수 있다
  o.right.style.scrollMarginBottom = bar.offsetHeight + 90 + 'px';   // 정답 보기가 결과 칸 뒤에 숨지 않게
  o.right.scrollIntoView({ block: 'nearest' });
}

/* ===== 헷갈리는 짝 (카드 탭) =====
   data/history-pairs.json (tools/history_pairs.py): groups = 헷갈리는 말 묶음 + 말마다 구별 포인트, qs = 카드 문장의 그 말 자리를 빈칸(___)으로 만든 문제
   ① 빈칸에 맞는 말 고르기 (정답 + 같은 묶음의 말 최대 3개) → ② "그럼 「보기에 있던 다른 말」은?" 구별 포인트 고르기. 둘 다 맞혀야 1점.
   기록 ma_pairs = { miss:{문제id: 틀린 횟수}, last:{문제id: 1|0} }, 진행 중인 묶음 ma_pround (새로고침해도 이어짐, mine = 틀린 문제에서 고른 것 {w: ①의 말, ask: ②에서 물은 말, p: ②에서 고른 말}) */
let basePairs = null, cMode = LS.get('ma_cmode', 'card'), pStore = LS.get('ma_pairs', { miss: {}, last: {} });
let pRound = null, pStep = 0, pPick = null;   // pPick = 지금 문제의 보기·② 대상
const hasPairs = () => !!(basePairs && basePairs.subject === curSubject && !MANAGE);
const pGroup = id => basePairs.groups.find(g => g.id === id);
const pPoint = (g, t) => (g.terms.find(x => x.t === t) || {}).point || '';
// 카드 탭 방식: card 카드 넘기기 / quiz 4지선다(모든 과목) / pair 헷갈리는 짝(짝 데이터가 있는 과목만)
function syncCMode() {
  if (cMode === 'pair' && !hasPairs()) cMode = 'card';
  $('cMode').classList.toggle('hidden', MANAGE); $('cModePair').classList.toggle('hidden', !hasPairs());
  $('cMode').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === cMode));
  $('pOrder').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === LS.get('ma_porder', 'plain')));
  ['card', 'quiz', 'pair'].forEach(m => document.querySelectorAll(`#tab-cards .${m}Only`).forEach(x => { if (!x.className.split(' ').some(k => k === cMode + 'Only')) x.classList.add('hidden'); }));
  document.querySelectorAll(`#tab-cards .${cMode}Only`).forEach(x => x.classList.remove('hidden'));
}
function startCMode(resume) { cMode === 'pair' ? startPairs(resume) : cMode === 'quiz' ? startQuiz(resume) : startDeck(resume); }
$('cMode').querySelectorAll('button').forEach(b => b.onclick = () => { cMode = b.dataset.v; LS.set('ma_cmode', cMode); syncCMode(); startCMode(true); });
$('pOrder').querySelectorAll('button').forEach(b => b.onclick = () => { LS.set('ma_porder', b.dataset.v); syncCMode(); startCMode(false); });
function pairPool() { return hasPairs() ? basePairs.qs.filter(q => inPart(q, $('fPart').value)) : []; }
const pSave = () => LS.set('ma_pround', pRound);
function startPairs(resume, list) {
  const key = curSubject + '|' + $('fPart').value, saved = LS.get('ma_pround', null), byId = {};
  (basePairs ? basePairs.qs : []).forEach(q => byId[q.id] = q);
  pStep = 0; pPick = null;
  if (resume && saved && saved.key === key && saved.ids.every(id => byId[id])) { pRound = saved; drawPair(); return; }
  let ids = list;
  if (!ids) {
    // 맞힌 짝(last = 1)은 뒤로: 아직 못 맞힌 짝을 먼저 채우고, 다 맞혔으면 맞힌 짝으로 다시 확인
    const pool = shuffle(pairPool()), miss = id => pStore.miss[id] || 0, solved = id => pStore.last[id] === 1 ? 1 : 0;
    const byMiss = LS.get('ma_porder', 'plain') === 'miss';
    pool.sort((x, y) => solved(x.id) - solved(y.id) || (byMiss ? miss(y.id) - miss(x.id) : 0));
    ids = pool.slice(0, 12).map(q => q.id);
  }
  pRound = { key, ids: shuffle(ids), done: 0, score: 0, wrong: [] }; pSave(); drawPair();
}
function pairRecord(q, ok) {
  pStore.last[q.id] = ok ? 1 : 0;
  if (!ok) { pStore.miss[q.id] = (pStore.miss[q.id] || 0) + 1; grade(q.card, false); }  // 틀린 짝 → 카드 탭 '몰랐던 카드'에도
  LS.set('ma_pairs', pStore);
}
// 이 범위에서 맞힌 짝 수
function pairProg() {
  const pool = pairPool(), n = pool.filter(q => pStore.last[q.id] === 1).length;
  $('pairProg').innerHTML = pool.length ? `<span class="pdot"></span>이 범위 맞힌 짝 <b>${n}</b> / ${pool.length}<span class="pbar"><i style="width:${Math.round(n / pool.length * 100)}%"></i></span>` : '';
}
// 초기화: whole = 짝 전체, 아니면 위에서 고른 단원 범위만. 맞힘·틀린 횟수 기록과 진행 중 묶음을 지운다.
function resetPairs(whole) {
  const ids = (whole ? basePairs.qs : pairPool()).map(q => q.id);
  const n = ids.filter(id => pStore.last[id] != null || pStore.miss[id]).length;
  const where = whole ? '헷갈리는 짝 전체' : `「${($('fPart').selectedOptions[0]?.textContent || '이 범위').replace(/\s*\(\d+\)$/, '')}」 범위`;
  if (!n) { alert('초기화할 기록이 없어요.'); return; }
  if (!confirm(`${where}의 짝 기록(맞힘 ${ids.filter(id => pStore.last[id] === 1).length}개 · 틀린 횟수)을 지울까요?\n초록 동그라미가 사라지고 처음부터 다시 나와요.`)) return;
  if (whole) pStore = { miss: {}, last: {} }; else ids.forEach(id => { delete pStore.last[id]; delete pStore.miss[id]; });
  LS.set('ma_pairs', pStore); LS.set('ma_pround', null); startPairs(false);
}
$('pResetPart').onclick = () => resetPairs(false);
$('pResetAll').onclick = () => resetPairs(true);
function drawPair() {
  pairProg();
  const area = $('pairArea'), byId = {}; basePairs.qs.forEach(q => byId[q.id] = q);
  const total = pRound ? pRound.ids.length : 0;
  if (!total) { area.innerHTML = '<div class="empty muted center" style="padding:30px 0">이 범위에는 헷갈리는 짝 문제가 없어요. 위에서 단원을 바꿔 보세요.</div>'; return; }
  const filled = (q, word) => esc(q.s).replace(/___/g, word);
  if (pRound.done >= total) {
    const wrong = pRound.wrong.map(id => byId[id]).filter(Boolean);
    const picks = q => {   // 틀린 단계의 내 답과 정답 (예전에 푼 묶음에는 내 답이 없다)
      const m = (pRound.mine || {})[q.id], g = pGroup(q.g); if (!m) return '';
      return (m.w === q.a ? '' : ansLine(false, m.w) + ansLine(true, q.a))
        + (m.p === m.ask ? '' : `<small>② 「${esc(m.ask)}」는?</small>${ansLine(false, pPoint(g, m.p))}${ansLine(true, pPoint(g, m.ask))}`);
    };
    area.innerHTML = `<div class="pcard"><div class="pscore">${pRound.score} / ${total}</div>${oxRow(pRound, total, -1)}
      <p class="muted center" style="margin:0">빈칸과 짝 구별을 둘 다 맞혀야 1점이에요.</p>
      <div class="row" style="justify-content:center">${wrong.length ? `<button class="btn good" id="pRetry">틀린 짝만 다시 (${wrong.length})</button>` : ''}<button class="btn" id="pAgain">새로 12개</button></div>
      ${wrong.length ? `<div class="plist">${wrong.map(q => `<div><b>${filled(q, `<u>${esc(q.a)}</u>`)}</b><small>${esc(q.a)}: ${esc(pPoint(pGroup(q.g), q.a))}</small>${picks(q)}</div>`).join('')}</div>` : ''}</div>`;
    if ($('pRetry')) $('pRetry').onclick = () => startPairs(false, wrong.map(q => q.id));
    $('pAgain').onclick = () => startPairs(); return;
  }
  const q = byId[pRound.ids[pRound.done]], g = pGroup(q.g);
  if (!pPick) {
    const shown = shuffle([q.a, ...shuffle(q.opts).slice(0, 3)]), others = shown.filter(t => t !== q.a);
    pPick = { shown, ask: others[Math.floor(Math.random() * others.length)], ok1: false, mine: null, why: null };
  }
  const missN = pStore.miss[q.id] || 0, before = pStore.last[q.id] === 1;
  const meta = `<div class="pmeta"><span>${pRound.done + 1} / ${total}</span><span>${before ? '<b class="okc">◯ 전에 맞힘</b> · ' : ''}${esc(g.name)}${missN ? ` · <b class="wdot">틀림 ${missN}</b>` : ''}</span><span>맞힘 ${pRound.score}</span></div>${oxRow(pRound, pRound.done, pRound.done)}`;
  if (pStep === 0) {
    area.innerHTML = `<div class="pcard">${meta}<span class="pstep">① 빈칸에 들어갈 말은?</span>
      <div class="pask"><div class="pq">${filled(q, '<u class="pgap">　　　</u>')}</div></div>
      <div class="popts">${pPick.shown.map(t => `<button class="popt" data-t="${esc(t)}"><span>${esc(t)}</span></button>`).join('')}</div></div>`;
    area.querySelectorAll('.popt').forEach(b => b.onclick = () => {
      pPick.mine = b.dataset.t; pPick.ok1 = pPick.mine === q.a; pStep = 1;
      pPick.why = shuffle(pPick.shown.map(t => ({ t, p: pPoint(g, t) }))); drawPair();
    });
  } else {
    area.innerHTML = `<div class="pcard">${meta}<div class="pask"><div class="pq">${filled(q, `<u>${esc(q.a)}</u>`)}</div><span class="pmark"></span></div>
      <div class="pverdict ${pPick.ok1 ? 'ok' : 'no'}">${pPick.ok1 ? `<span class="pans ok">${oxMark(true)}<b>① 맞았어요</b></span>` : ansLine(false, pPick.mine) + ansLine(true, q.a)}</div>
      <span class="pstep">② 그럼 「${esc(pPick.ask)}」는?</span>
      <div class="popts">${pPick.why.map(x => `<button class="popt why" data-t="${esc(x.t)}"><span>${esc(x.p)}</span></button>`).join('')}</div><div id="pFb"></div></div>`;
    area.querySelectorAll('.popt').forEach(b => b.onclick = () => {
      const { ok1, ask, mine, shown } = pPick, ok2 = b.dataset.t === ask, ok = ok1 && ok2;
      pairRecord(q, ok); pRound.done++;
      if (ok) pRound.score++; else { pRound.wrong.push(q.id); (pRound.mine = pRound.mine || {})[q.id] = { w: mine, ask, p: b.dataset.t }; }
      pSave(); pairProg();
      $('pFb').innerHTML = `<div class="ptable">${shown.map(t => `<div class="${t === q.a ? 'is-a' : ''}"><b>${esc(t)}</b><span>${esc(pPoint(g, t))}</span></div>`).join('')}</div>`;
      pStep = 0; pPick = null;
      showResult(area, pRound, pRound.done, {
        ok, right: [...area.querySelectorAll('.popt')].find(x => x.dataset.t === ask), mine: b,
        sub: ok1 ? '① 빈칸은 맞았어요' : ok2 ? '② 구별은 맞았어요' : '', next: drawPair,
        answer: [!ok1 && q.a, !ok2 && `「${ask}」 ${pPoint(g, ask)}`].filter(Boolean).join(' / ')
      });
    });
  }
}

/* ===== 4지선다 (카드 탭) =====
   카드의 q를 보고 a를 4개 중에 고르기. 오답 보기는 다른 카드의 답에서: 같은 소제목 > 같은 단원 > 같은 대단원 순으로 가깝고,
   연도·숫자 답에는 연도·숫자 답을 섞는다. 질문에 이미 나온 말·정답과 겹치는 말은 빼고 고른다.
   20문제 묶음, '그냥 하기 / 많이 틀린 것부터'. 기록 ma_quiz = { miss:{카드id: 틀린 횟수} }, 진행 중 묶음 ma_qround(보기도 저장 → 새로고침해도 같은 문제, mine = 틀린 문제에서 고른 답 {카드id: 답}) */
let qStore = LS.get('ma_quiz', { miss: {} }), qRound = null;
const QN = 20;
const qNorm = s => String(s).replace(/[\s·.,'"‘’“”()~\-『』「」→]/g, '').toLowerCase();
const isNumish = s => /\d/.test(s);
function quizOptions(c, pool) {
  const a = qNorm(c.a), q = qNorm(c.q), part = unitPart(c.unit);
  const seen = new Set([a]), cand = [];
  pool.forEach(o => {
    const k = qNorm(o.a);
    if (!k || seen.has(k) || k.includes(a) || a.includes(k) || q.includes(k)) return;
    seen.add(k);
    let s = o.topic && o.topic === c.topic && o.unit === c.unit ? 6 : o.unit === c.unit ? 4 : unitPart(o.unit) === part ? 2 : 0;
    if (isNumish(o.a) === isNumish(c.a)) s += 2;
    const r = Math.min(o.a.length, c.a.length) / Math.max(o.a.length, c.a.length); s += r * 2;   // 길이가 비슷할수록
    cand.push({ a: o.a, s: s + Math.random() * 1.5 });
  });
  cand.sort((x, y) => y.s - x.s);
  return shuffle([c.a, ...cand.slice(0, 3).map(x => x.a)]);
}
function quizPool() { return filterCards($('fSubject').value, 'all').filter(c => inPart(c, $('fPart').value)); }
const qSave = () => LS.set('ma_qround', qRound);
function startQuiz(resume, list) {
  const key = $('fSubject').value + '|' + $('fPart').value, saved = LS.get('ma_qround', null), byId = {};
  allCards().forEach(c => byId[c.id] = c);
  if (resume && saved && saved.key === key && saved.ids.every(id => byId[id])) { qRound = saved; drawQuiz(); return; }
  let ids = list;
  if (!ids) {
    const pool = shuffle(quizPool()), miss = id => qStore.miss[id] || 0;
    if (LS.get('ma_porder', 'plain') === 'miss') pool.sort((x, y) => miss(y.id) - miss(x.id));
    ids = pool.slice(0, QN).map(c => c.id);
  }
  qRound = { key, ids: shuffle(ids), done: 0, score: 0, wrong: [], opts: {}, picked: null }; qSave(); drawQuiz();
}
function drawQuiz() {
  const area = $('quizArea'), byId = {}; allCards().forEach(c => byId[c.id] = c);
  const total = qRound ? qRound.ids.length : 0;
  if (!total) { area.innerHTML = '<div class="muted center" style="padding:30px 0">이 범위에는 카드가 없어요. 위에서 단원을 바꿔 보세요.</div>'; return; }
  if (qRound.done >= total) {
    const wrong = qRound.wrong.map(id => byId[id]).filter(Boolean);
    const mine = qRound.mine || {};   // 예전에 푼 묶음에는 내 답이 없다
    area.innerHTML = `<div class="pcard"><div class="pscore">${qRound.score} / ${total}</div>${oxRow(qRound, total, -1)}
      <div class="row" style="justify-content:center">${wrong.length ? `<button class="btn good" id="qRetry">틀린 것만 다시 (${wrong.length})</button>` : ''}<button class="btn" id="qAgain">새로 ${QN}문제</button></div>
      ${wrong.length ? `<div class="plist">${wrong.map(c => `<div>${esc(c.q)}${mine[c.id] ? ansLine(false, mine[c.id]) : ''}${ansLine(true, c.a)}</div>`).join('')}</div>` : ''}</div>`;
    if ($('qRetry')) $('qRetry').onclick = () => startQuiz(false, wrong.map(c => c.id));
    $('qAgain').onclick = () => startQuiz(false); return;
  }
  const c = byId[qRound.ids[qRound.done]];
  if (!qRound.opts[c.id]) { qRound.opts[c.id] = quizOptions(c, quizPool().length >= 8 ? quizPool() : filterCards($('fSubject').value, 'all')); qSave(); }
  const opts = qRound.opts[c.id], missN = qStore.miss[c.id] || 0, picked = qRound.picked;
  const meta = `<div class="pmeta"><span>${qRound.done + 1} / ${total}</span><span>${esc(unitTitle(c.unit) || c.unit || '')}${missN ? ` · <b class="wdot">틀림 ${missN}</b>` : ''}</span><span>맞힘 ${qRound.score}</span></div>`;
  area.innerHTML = `<div class="pcard">${meta}${oxRow(qRound, qRound.done, qRound.done)}<div class="pask"><div class="pq">${esc(c.q)}</div><span class="pmark"></span></div>
    <div class="popts">${opts.map((o, i) => `<button class="popt" data-i="${i}">${'①②③④'[i]}<span>${esc(o)}</span></button>`).join('')}</div><div id="qFb"></div></div>`;
  const reveal = i => {
    const row = (t, v) => v ? `<div><b>${t}</b><span>${esc(v)}</span></div>` : '', btns = area.querySelectorAll('.popt');
    $('qFb').innerHTML = (c.sentence || c.exp ? `<div class="ptable pexp">${row('문장', c.sentence)}${row('해설', c.exp)}</div>` : '') + (refHtml(c) ? `<div class="ref">${refHtml(c)}</div>` : '');
    showResult(area, qRound, qRound.done + 1, {
      ok: opts[i] === c.a, right: btns[opts.indexOf(c.a)], mine: btns[i], answer: c.a,
      next: () => { qRound.done++; qRound.picked = null; qSave(); drawQuiz(); }
    });
  };
  if (picked != null) { reveal(picked); return; }   // 새로고침 전에 고른 문제
  area.querySelectorAll('.popt').forEach(b => b.onclick = () => {
    const i = +b.dataset.i, ok = opts[i] === c.a;
    qRound.picked = i; if (ok) qRound.score++; else { qRound.wrong.push(c.id); (qRound.mine = qRound.mine || {})[c.id] = opts[i]; qStore.miss[c.id] = (qStore.miss[c.id] || 0) + 1; LS.set('ma_quiz', qStore); grade(c.id, false); }
    qSave(); reveal(i);
  });
}

/* ===== 시작 ===== */
async function init() {
  try { const r = await fetch('data/cards.json', { cache: 'no-cache' }); baseCards = await r.json(); } catch { baseCards = []; }
  try { const r = await fetch('data/summaries.json', { cache: 'no-cache' }); baseSums = await r.json(); } catch { baseSums = []; }
  try { const r = await fetch('data/sources.json', { cache: 'no-cache' }); baseSrcs = await r.json(); } catch { baseSrcs = []; }
  try { const r = await fetch('data/texts.json', { cache: 'no-cache' }); baseTxts = await r.json(); } catch { baseTxts = []; }
  try { const r = await fetch('data/mindmap.json', { cache: 'no-cache' }); baseMaps = await r.json(); } catch { baseMaps = {}; }
  try { const r = await fetch('data/history-pairs.json', { cache: 'no-cache' }); basePairs = await r.json(); } catch { basePairs = null; }
  refreshCommon(); startDeck(true);
  if (MANAGE) { document.body.classList.add('manage'); goTab('review'); return; }
  if (!curSubject || !subjects().includes(curSubject)) showPicker();
  else { const t = LS.get('ma_tab', 'blank'), btn = document.querySelector(`.tabs button[data-tab="${t}"]`); btn && !btn.classList.contains('hidden') && t !== 'walk' ? goTab(t) : renderBlank(); }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
init();
