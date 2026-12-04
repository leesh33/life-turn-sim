/* ─────────────────────────────────────────────
   app.js — 화면 렌더링과 조작
   「인생 한 턴」
   ───────────────────────────────────────────── */
(function () {
  'use strict';

  var Life = window.Life;
  var state = null;
  var pickedAge = 1;
  var pickedGender = '남';
  var screenName = 'start';
  var hallReturn = 'start';
  /* 시작 화면은 네 화면으로 나뉜다 — 홈 · 목표 · 나이·시나리오 · 캐릭터 (2026-12-04) */
  var START_PANES = ['home', 'goal', 'start', 'who'];
  var startStep = 0;
  var hallTab = 'all';

  /* ── 🏆 전체 랭킹(전당 두 번째 탭) 상태 ── */
  var hallView = 'mine';        // mine | global
  var lgSort = 'score';         // score | assets
  var lgData = null;
  var lgLoading = false;
  var lgError = '';
  var lgToastOnce = false;

  /* ── 출발 시나리오 · 가문 이어받기 (2026-11-20) ──
     시작 화면에서 고른 값은 Life.newGame({ scenario, legacy }) 로 넘긴다.
     마지막에 고른 시나리오는 localStorage 에 남겨 다음 판의 기본값으로 쓴다. */
  var SCENARIO_KEY = 'lifeTurnSim.scenario.v1';
  var GENDER_KEY = 'lifeTurnSim.gender.v1';     // 마지막에 고른 성별 — 다음 판의 기본값
  var MODE_KEY = 'lifeTurnSim.mode.v1';         // 마지막에 고른 진행 속도 — 다음 판의 기본값
  var GOAL_KEY = 'lifeTurnSim.goal.v1';         // 마지막에 고른 이번 생 목표 — 다음 판의 기본값
  var FLASH_KEY = 'lifeTurnSim.flash.v1';      // 화면을 새로 열며 한 번 보여 줄 안내(삭제 완료 등)
  var pickedScenario = 'kr';
  var pickedMode = 'normal';
  var pickedGoal = 'asset';
  var pickedLegacy = null;
  try {
    var savedScenario = localStorage.getItem(SCENARIO_KEY);
    if (savedScenario && Life && Life.scenarioOf(savedScenario).id === savedScenario) pickedScenario = savedScenario;
    var savedGender = localStorage.getItem(GENDER_KEY);
    if (savedGender === '남' || savedGender === '여' || savedGender === '랜덤') pickedGender = savedGender;
    var savedMode = localStorage.getItem(MODE_KEY);
    if (savedMode === 'fast' || savedMode === 'normal') pickedMode = savedMode;
    var savedGoal = localStorage.getItem(GOAL_KEY);
    if (savedGoal && (savedGoal === 'free' || savedGoal === 'random' || (Life && Life.goalById(savedGoal)))) pickedGoal = savedGoal;
  } catch (e) {}

  /* ── 5초 자동 넘김 ──
     결과 화면이 뜨면 5초 카운트다운 뒤 다음 턴으로 넘어간다.
     · 기존 '다음 1개월 진행하기' 버튼 = 타이머를 끄고 즉시 이동
     · ⏸ 일시정지 토글 = 남은 시간을 붙잡아 두고 멈춤(다시 누르면 재개)
     · 졸업식·엔딩으로 넘어가는 턴에서는 자동 넘김이 걸리지 않는다
     · 화면을 벗어나거나(전당·일지·요약·새로 시작) 탭이 숨겨지면 타이머를 정리한다 */
  var AUTO_SECONDS = 5;
  var AUTO_PAUSED_KEY = 'lifeTurnSim.autoPaused';
  var auto = { tick: null, deadline: 0, remain: 0, running: false, paused: false };
  try { auto.paused = localStorage.getItem(AUTO_PAUSED_KEY) === '1'; } catch (e) {}

  var LABEL = { hp: '체력', mental: '멘탈', charm: '매력', asset: '재산', social: '호감도', intel: '역량', luck: '행운' };

  function $(id) { return document.getElementById(id); }
  function h(str) { return String(str == null ? '' : str); }
  function esc(str) {
    return h(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function num(v) { return Math.round(v); }
  // 점수는 소수 한 자리까지 (반올림해 같은 숫자처럼 보이는 서로 다른 기록을 구분)
  function scoreText(v) {
    var n = Math.round((v || 0) * 10) / 10;
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
  }

  /* 마지막에 고른 성별을 칩에 되살린다 — 안 골랐으면 첫 번째(남)가 켜져 있다 */
  function syncGenderChips() {
    Array.prototype.forEach.call(document.querySelectorAll('#genderChips .chip'), function (c) {
      c.classList.toggle('active', c.dataset.g === pickedGender);
      c.setAttribute('aria-pressed', c.dataset.g === pickedGender ? 'true' : 'false');
    });
  }

  /* ── 시작 화면 ── */
  function renderStart() {
    var grid = $('ageGrid');
    grid.innerHTML = Life.START_AGES.map(function (a) {
      return '<button type="button" class="age-card' + (a.age === pickedAge ? ' selected' : '') +
        '" data-age="' + a.age + '" data-wide="' + a.wide + '">' +
        '<span class="ac-emoji">' + a.emoji + '</span>' +
        '<span class="ac-body"><span class="ac-age">' + a.age + '세</span>' +
        '<span class="ac-label">' + a.label + '</span></span>' +
        '</button>';
    }).join('');

    var saved = Life.load();
    var card = $('resumeCard');
    document.getElementById('screen-start').classList.toggle('has-resume', !!saved);
    if (saved) {
      card.hidden = false;
      $('resumeName').textContent = saved.name + ' · ' + Math.min(saved.age, Life.END_AGE) + '세';
      $('resumeMeta').textContent = resumeLine(saved);
      // 목표 진행률 막대 — 한 줄 소개와 같은 값을 시각적으로 한 번 더
      var pct = 0;
      try {
        var gp = Life.goalProgress(saved);
        if (gp) pct = Math.round(gp.pct);
      } catch (e) { /* 목표가 없어도 카드는 뜬다 */ }
      var fill = $('resumeProgFill');
      if (fill) fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    } else {
      card.hidden = true;
    }
    // 저장된 인생이 없으면 '새로 시작하기'가 유일한 주 버튼 — 채운 색으로 세운다
    var newBtn = $('newStartBtn');
    if (newBtn) newBtn.classList.toggle('primary', !saved);

    var mine = Life.hallMine();
    var hallLabel = $('hallLabelStart');
    if (hallLabel) hallLabel.textContent = '명예의 전당' + (mine.length ? ' ' + mine.length : '');

    renderScenarios();
    renderModes();
    renderGoals();
    renderLegacy();
  }

  /* ── 💾 이어하기 카드의 한 줄 — 현재 목표·진행률·선택 수 ── */
  function resumeLine(saved) {
    var bits = [];
    var p = null;
    try { p = Life.goalProgress(saved); } catch (e) {}
    if (p) bits.push(p.emoji + ' ' + p.name + ' ' + Math.round(p.pct) + '%');
    else bits.push('🕊️ 목표 없이');
    if (saved.legacy) bits.push('🧬 ' + saved.legacy.gen + '대');
    bits.push(saved.history.length + '개의 선택');
    bits.push(saved.ended ? '엔딩' : (saved.grad ? '졸업 결산' : '진행 중'));
    return bits.join(' · ');
  }

  /* ── 🎯 이번 생의 목표 (2026-12-04 · 스텝 1)
     다섯 목표는 실제 능력치·인생 점수와 그대로 맞물린다. 자유·랜덤은 아래 한 줄에 따로 둔다.
     고른 값은 localStorage 에 남아 다음 판의 기본값이 된다. */
  function goalFreeList() {
    return [
      Life.GOAL_FREE,
      { id: 'random', emoji: '🎲', name: '랜덤', title: '다섯 중 하나',
        aim: '무작위', how: '다섯 목표 중 하나를 뽑아 시작합니다' }
    ];
  }

  function renderGoals() {
    var row = $('goalRow');
    if (row && Life && Life.GOALS) {
      row.innerHTML = Life.GOALS.map(function (g) {
        var on = g.id === pickedGoal;
        return '<button type="button" class="goal-card' + (on ? ' active' : '') + '"' +
          ' data-goal="' + g.id + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
          ' title="' + esc(g.how) + '">' +
          '<span class="goc-emoji" aria-hidden="true">' + g.emoji + '</span>' +
          '<span class="goc-body">' +
            '<span class="goc-name">' + esc(g.name) + '<i>' + esc(g.title) + '</i></span>' +
            '<span class="goc-how">' + esc(g.how) + '</span>' +
          '</span>' +
          '<span class="goc-check" aria-hidden="true">✓</span>' +
          '</button>';
      }).join('');
    }
    var extra = $('goalExtraRow');
    if (extra) {
      extra.innerHTML = goalFreeList().map(function (g) {
        var on = g.id === pickedGoal;
        return '<button type="button" class="gfree' + (on ? ' active' : '') + '"' +
          ' data-goal="' + g.id + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
          ' title="' + esc(g.how) + '">' +
          '<span class="gf-emoji" aria-hidden="true">' + g.emoji + '</span>' +
          '<span class="gf-body"><b>' + esc(g.name) + '</b><i>' + esc(g.title) + '</i></span>' +
          '</button>';
      }).join('');
    }
    renderWhoSummary();
  }

  /* ── ⚡ 진행 속도 칩 (2026-11-28) ── */
  function renderModes() {
    var row = $('modeRow');
    if (!row || !Life || !Life.MODES) return;
    row.innerHTML = Life.MODES.map(function (m) {
      var on = m.id === pickedMode;
      return '<button type="button" class="mode-chip' + (on ? ' active' : '') + '"' +
        ' data-mode="' + m.id + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
        ' title="' + esc(m.desc) + '">' +
        '<span class="mc-emoji" aria-hidden="true">' + m.emoji + '</span>' +
        '<span class="mc-body"><b>' + esc(m.name) + '</b><i>' + esc(m.id === 'fast' ? '3~5분' : '한 달씩') + '</i></span>' +
        '</button>';
    }).join('');
    var hint = $('modeHint');
    if (hint) hint.textContent = Life.modeOf(pickedMode).hint || '';
    var start = $('screen-start');
    if (start) start.classList.toggle('has-fast', pickedMode === 'fast');
    renderWhoSummary();
  }

  /* ── 출발 시나리오 칩 ── */
  function renderScenarios() {
    var row = $('scenarioRow');
    if (!row || !Life || !Life.SCENARIOS) return;
    row.innerHTML = Life.SCENARIOS.map(function (sc) {
      var on = sc.id === pickedScenario;
      return '<button type="button" class="scenario-card' + (on ? ' active' : '') + '"' +
        ' data-sc="' + sc.id + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
        ' title="' + esc(sc.desc) + '">' +
        '<span class="scc-emoji" aria-hidden="true">' + sc.emoji + '</span>' +
        '<span class="scc-body"><b>' + esc(sc.short) + '</b><i>' + esc(sc.hint) + '</i></span>' +
        '</button>';
    }).join('');
    renderWhoSummary();
  }

  /* ── 가문 이어받기 줄 (전당에 내 기록이 있을 때만 보인다) ── */
  function ancestorsNow() {
    if (!Life || typeof Life.ancestors !== 'function') return [];
    try { return Life.ancestors() || []; } catch (e) { return []; }
  }

  function currentAncestor(list) {
    if (!pickedLegacy) return null;
    var all = list || ancestorsNow();
    for (var i = 0; i < all.length; i++) if (all[i].recId === pickedLegacy) return all[i];
    return null;
  }

  function renderLegacy() {
    var row = $('legacyRow');
    if (!row) return;
    var list = ancestorsNow();
    var startScreen = $('screen-start');
    if (!list.length) {
      row.hidden = true;
      pickedLegacy = null;
      if (startScreen) startScreen.classList.remove('has-legacy');
      return;
    }
    var cur = currentAncestor(list);
    if (pickedLegacy && !cur) pickedLegacy = null;
    row.hidden = false;
    // 가문 줄이 한 줄 더 차지하므로 시작 화면 머리를 조금 더 압축한다(styles.css .has-legacy)
    if (startScreen) startScreen.classList.add('has-legacy');
    row.classList.toggle('on', !!cur);
    $('legacyName').textContent = cur
      ? '가문 이어받기 · ' + cur.name + ' (' + cur.gen + '대)'
      : '새 인물로 시작';
    $('legacySub').textContent = cur
      ? cur.family + ' · 유산 ' + cur.heirText + ' · ' + cur.bonus.label + ' +' + cur.bonus.amount
      : '이전 회차의 재산·재능을 물려받아 시작할 수 있어요';
    renderWhoSummary();
  }

  function openLegacyModal() {
    var list = ancestorsNow();
    if (!list.length) { toast('이어받을 가문이 아직 없어요'); return; }
    var html = '<button type="button" class="lm-item' + (pickedLegacy ? '' : ' active') + '" data-rec="">' +
      '<div class="lm-top"><span class="lg-emoji" aria-hidden="true">👤</span>' +
        '<span class="lm-name">새 인물로 시작</span>' +
        (pickedLegacy ? '' : '<span class="lm-check">✓ 선택됨</span>') + '</div>' +
      '<div class="lm-meta">가문 없이 처음부터 · 물려받는 것 없음</div>' +
      '</button>';
    list.forEach(function (a) {
      var on = pickedLegacy === a.recId;
      var meta = [];
      if (a.stageLabel) meta.push(a.stageLabel);
      if (a.age) meta.push(a.age + '세');
      if (a.grade) meta.push(a.grade + '등급');
      meta.push('남긴 재산 ' + a.assetText);
      html += '<button type="button" class="lm-item' + (on ? ' active' : '') + '" data-rec="' + esc(a.recId) + '">' +
        '<div class="lm-top"><span class="lm-gen">' + a.gen + '대</span>' +
          '<span class="lm-name">' + esc(a.name) + '</span>' +
          (on ? '<span class="lm-check">✓ 선택됨</span>' : '') + '</div>' +
        '<div class="lm-meta">' + esc(meta.join(' · ')) + '</div>' +
        (a.title ? '<div class="lm-title">' + esc(a.title) + '</div>' : '') +
        (a.spouse ? '<div class="lm-family">👪 ' + esc(a.family) + '</div>' : '') +
        '<div class="lm-gain"><span>유산 ' + esc(a.heirText) + '</span>' +
          '<span>' + esc(a.trait) + ' · ' + esc(a.bonus.label) + ' +' + a.bonus.amount + '</span></div>' +
        '</button>';
    });
    $('lmList').innerHTML = html;
    $('lmList').scrollTop = 0;
    $('legacyModal').hidden = false;
    $('legacyModal').setAttribute('aria-hidden', 'false');
  }

  function closeLegacyModal() {
    $('legacyModal').hidden = true;
    $('legacyModal').setAttribute('aria-hidden', 'true');
  }

  function pickLegacy(recId) {
    pickedLegacy = recId || null;
    closeLegacyModal();
    renderLegacy();
    var cur = currentAncestor();
    toast(cur ? '🧬 ' + cur.family + ' · ' + cur.gen + '대' : '새 인물로 시작합니다');
  }

  /* ── 3단계 아래 '고른 것 확인' — 목표·시작·출발 한눈에 ── */
  function renderWhoSummary() {
    var el = $('whoSummary');
    if (!el || !Life) return;
    var goal;
    if (pickedGoal === 'random') goal = { emoji: '🎲', name: '랜덤', aim: '다섯 중 하나' };
    else if (pickedGoal === 'free') goal = { emoji: '🕊️', name: '자유', aim: '목표 없이' };
    else goal = Life.goalById(pickedGoal) || { emoji: '🎯', name: '자산', aim: '' };
    var age = null;
    (Life.START_AGES || []).forEach(function (a) { if (a.age === pickedAge) age = a; });
    var sc = Life.scenarioOf(pickedScenario);
    var lg = currentAncestor();
    var rows = [
      ['🎯', '이번 생의 목표', goal.name + (goal.aim ? ' · ' + goal.aim : '')],
      ['👶', '시작', age ? age.age + '세 · ' + age.label : pickedAge + '세'],
      ['🏠', '출발', sc.short + (lg ? ' · 🧬 ' + lg.gen + '대' : '')]
    ];
    el.innerHTML = rows.map(function (r) {
      return '<div class="ws-row"><span class="ws-emoji" aria-hidden="true">' + r[0] + '</span>' +
        '<span class="ws-label">' + esc(r[1]) + '</span>' +
        '<b class="ws-value">' + esc(r[2]) + '</b></div>';
    }).join('');
  }

  /* ── 시작 화면 네 화면 전환 (홈 → 목표 → 나이·시나리오 → 캐릭터) ── */
  function showStartStep(n, opts) {
    startStep = Math.max(0, Math.min(START_PANES.length - 1, Number(n) || 0));
    var sec = $('screen-start');
    if (!sec) return;
    sec.setAttribute('data-step', START_PANES[startStep]);
    if (startStep === 3) renderWhoSummary();
    Array.prototype.forEach.call(sec.querySelectorAll('.start-pane'), function (pane) {
      var on = pane.getAttribute('data-pane') === START_PANES[startStep];
      pane.classList.toggle('active', on);
      if (!on) return;
      var scroller = pane.querySelector('.step-body') || pane.querySelector('.start-scroll');
      if (scroller) scroller.scrollTop = 0;
    });
    // 단계를 옮길 때 이름 입력의 키보드가 남아 있지 않게 닫는다
    if (opts && opts.blur && document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
  }

  function bindStart() {
    // ── 스텝 이동 ──
    var nav = { newStartBtn: 1, step1Back: 0, step1Next: 2, step2Back: 1, step2Next: 3, step3Back: 2 };
    Object.keys(nav).forEach(function (id) {
      var btn = $(id);
      if (btn) btn.addEventListener('click', function () { showStartStep(nav[id], { blur: true }); });
    });

    $('ageGrid').addEventListener('click', function (e) {
      var btn = e.target.closest('.age-card');
      if (!btn) return;
      pickedAge = Number(btn.dataset.age);
      Array.prototype.forEach.call(document.querySelectorAll('.age-card'), function (c) {
        c.classList.toggle('selected', Number(c.dataset.age) === pickedAge);
      });
    });

    $('scenarioRow').addEventListener('click', function (e) {
      var chip = e.target.closest('.scenario-card');
      if (!chip) return;
      pickedScenario = chip.dataset.sc;
      renderScenarios();
      if (window.Sfx) window.Sfx.pick();
    });

    ['goalRow', 'goalExtraRow'].forEach(function (id) {
      var row = $(id);
      if (!row) return;
      row.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-goal]');
        if (!chip) return;
        pickedGoal = chip.dataset.goal;
        try { localStorage.setItem(GOAL_KEY, pickedGoal); } catch (err) {}
        renderGoals();
        if (window.Sfx) window.Sfx.pick();
      });
    });

    var modeRow = $('modeRow');
    if (modeRow) modeRow.addEventListener('click', function (e) {
      var chip = e.target.closest('.mode-chip');
      if (!chip) return;
      pickedMode = chip.dataset.mode === 'fast' ? 'fast' : 'normal';
      try { localStorage.setItem(MODE_KEY, pickedMode); } catch (err) {}
      renderModes();
      if (window.Sfx) window.Sfx.pick();
    });

    $('legacyRow').addEventListener('click', openLegacyModal);
    $('lmClose').addEventListener('click', closeLegacyModal);
    $('legacyModal').addEventListener('click', function (e) {
      if (e.target === $('legacyModal')) closeLegacyModal();
    });
    $('lmList').addEventListener('click', function (e) {
      var item = e.target.closest('.lm-item');
      if (!item) return;
      pickLegacy(item.dataset.rec || null);
    });

    $('genderChips').addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      pickedGender = chip.dataset.g;
      try { localStorage.setItem(GENDER_KEY, pickedGender); } catch (err) {}
      syncGenderChips();
    });

    $('startBtn').addEventListener('click', startGame);
    $('nameInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); startGame(); }
    });
    $('resumeCard').addEventListener('click', function () {
      var saved = Life.load();
      if (!saved) { renderStart(); return; }
      state = saved;
      if (saved.ended) { renderEnding(true); return; }
      if (saved.grad) { renderGrad(); return; }
      showScreen('play');
      renderGame();
    });
    $('hallBtnStart').addEventListener('click', openHall);
    var fbStart = $('fbBtnStart');
    if (fbStart) fbStart.addEventListener('click', openFeedback);
  }

  /* ── 💬 제안·제보 게시판 ──
     지금 플레이 중인 이름·나이·개월차·사건 제목을 넘겨
     버그 제보의 '발생 위치/나이'를 자동으로 채운다. */
  function openFeedback() {
    autoClear();
    if (!window.Feedback) { toast('게시판을 불러오지 못했습니다'); return; }
    var ctx = { screen: screenName, name: '익명', age: null, month: null, eventTitle: '' };
    if (state) {
      ctx.name = state.name || '익명';
      ctx.age = state.age;
      ctx.month = state.month;
      try {
        var ev = Life.currentEvent(state);
        if (ev) ctx.eventTitle = typeof ev.title === 'function' ? ev.title(state) : ev.title;
      } catch (e) { /* 이벤트를 못 찾아도 나이·개월차는 넘긴다 */ }
    }
    window.Feedback.open(ctx);
  }

  function startGame() {
    var name = $('nameInput').value.trim() || '나';
    var legacyId = currentAncestor() ? pickedLegacy : null;
    // 🎲 랜덤 — 다섯 목표 중 하나를 뽑아 그 목표로 시작한다(고른 칩은 '랜덤' 그대로 남긴다)
    var goalId = pickedGoal;
    if (goalId === 'random') {
      var pool = Life.GOALS || [];
      goalId = pool.length ? pool[Math.floor(Math.random() * pool.length)].id : 'free';
    }
    state = Life.newGame({
      name: name,
      gender: pickedGender,
      startAge: pickedAge,
      scenario: pickedScenario,
      legacy: legacyId,
      mode: pickedMode,
      goal: goalId
    });
    try { localStorage.setItem(GENDER_KEY, pickedGender); } catch (e) {}
    // 미션 출발선(그 나이대에 들어설 때의 값)을 처음부터 저장본에 남긴다
    if (window.LifeAvatar) window.LifeAvatar.ensureBase(state);
    try { localStorage.setItem(SCENARIO_KEY, pickedScenario); } catch (e) {}
    try { localStorage.setItem(GOAL_KEY, pickedGoal); } catch (e) {}
    Life.save(state);
    showScreen('play');
    renderGame();
    if (window.Sfx) window.Sfx.turn();
    var cameoCount = state.cameos ? state.cameos.length : 0;
    var goalP = Life.goalProgress(state);
    var bits = [];
    if (goalP) bits.push('🎯 ' + goalP.aim);
    else bits.push('🕊️ 목표 없이');
    if (state.legacy) bits.push('🧬 ' + state.legacy.family + ' · ' + state.legacy.gen + '대');
    else if (state.scenario && state.scenario !== 'kr') {
      var sc = Life.scenarioOf(state.scenario);
      bits.push(sc.emoji + ' ' + sc.name);
    }
    if (cameoCount) bits.push('이전 인생 인물 ' + cameoCount + '명');
    if (state.mode === 'fast') bits.unshift('⚡ 빠른 모드');
    toast(bits.join(' · ') + ' — 인생이 시작되었습니다');
  }

  /* ── 화면 전환 ── */
  function showScreen(name) {
    if (name !== 'play') { autoClear(); closeCheckpoint(); }
    ['start', 'play', 'ending', 'grad', 'hall'].forEach(function (n) {
      var el = $('screen-' + n);
      if (el) el.classList.toggle('active', n === name);
      // 시작 화면으로 돌아오면 언제나 홈부터 (전당·새로 시작 뒤)
      if (n === 'start' && n === name) showStartStep(0);
    });
    var st = $('screen-' + name);
    if (st) st.scrollTop = 0;
    screenName = name;
  }

  /* ── 5초 자동 넘김 동작부 ── */
  function autoClear() {
    clearInterval(auto.tick);
    auto.tick = null;
    auto.running = false;
  }

  function autoPaint(remain) {
    var num = $('autoNum');
    var fill = $('autoFill');
    var chip = $('autoChip');
    var secs = Math.max(0, Math.ceil(remain / 1000));
    if (num) num.textContent = secs;
    if (fill) fill.style.width = Math.max(0, Math.min(100, (remain / (AUTO_SECONDS * 1000)) * 100)).toFixed(1) + '%';
    if (chip) chip.classList.toggle('urgent', remain <= 2000);
  }

  function autoRun() {
    auto.running = true;
    auto.deadline = Date.now() + auto.remain;
    clearInterval(auto.tick);
    var row = $('autoRow');
    if (row) row.dataset.mode = 'run';
    var label = $('autoLabel');
    if (label) label.innerHTML = '<span id="autoNum">' + Math.max(1, Math.ceil(auto.remain / 1000)) + '</span>초 후 다음 턴';
    var btn = $('autoPause');
    if (btn) { btn.textContent = '⏸ 일시정지'; btn.setAttribute('aria-pressed', 'false'); btn.hidden = false; }
    autoPaint(auto.remain);
    auto.tick = setInterval(function () {
      auto.remain = auto.deadline - Date.now();
      if (auto.remain <= 0) {
        auto.remain = 0;
        autoClear();
        advance();
        return;
      }
      autoPaint(auto.remain);
    }, 100);
  }

  function autoPausedState() {
    var row = $('autoRow');
    if (row) row.dataset.mode = 'paused';
    var label = $('autoLabel');
    if (label) {
      label.innerHTML = auto.remain > 0
        ? '⏸ 일시정지됨 · <span id="autoNum">' + Math.ceil(auto.remain / 1000) + '</span>초 남음'
        : '⏸ 일시정지됨 · 자동 넘김 꺼짐';
    }
    var btn = $('autoPause');
    if (btn) { btn.textContent = '▶ 다시 시작'; btn.setAttribute('aria-pressed', 'true'); }
    var chip = $('autoChip');
    if (chip) chip.classList.remove('urgent');
  }

  function autoStopState(kind) {
    var row = $('autoRow');
    if (row) row.dataset.mode = 'stop';
    var label = $('autoLabel');
    if (label) {
      label.innerHTML = kind === 'grad'
        ? '🎓 다음은 졸업 결산 — 버튼으로 넘어가세요'
        : '🌅 다음은 인생 마무리 — 버튼으로 넘어가세요';
    }
    var btn = $('autoPause');
    if (btn) btn.hidden = true;
    var fill = $('autoFill');
    if (fill) fill.style.width = '0%';
  }

  // 다음 진행이 졸업식/엔딩이면 자동 넘김을 걸지 않는다(멈춰야 하는 화면)
  function autoPendingStop() {
    if (!state || !state.current || state.current.chosen === null) return null;
    if (state.month < Life.MONTHS) return null;
    if (state.age + 1 > Life.END_AGE) return 'ending';
    for (var i = 0; i < Life.GRADUATIONS.length; i++) {
      if (Life.GRADUATIONS[i].age === state.age) return 'grad';
    }
    return null;
  }

  function autoArm() {
    autoClear();
    var row = $('autoRow');
    if (!row || !state || !state.current || state.current.chosen === null) return;
    var btn = $('autoPause');
    if (btn) btn.hidden = false;
    var stop = autoPendingStop();
    if (stop) { autoStopState(stop); return; }
    auto.remain = AUTO_SECONDS * 1000;
    if (auto.paused) { auto.remain = 0; autoPausedState(); return; }
    autoRun();
  }

  function autoToggle() {
    var row = $('autoRow');
    if (!row) return;
    var mode = row.dataset.mode;
    if (mode === 'stop') return;
    if (mode === 'paused') {
      // 재개 — 사용자가 직접 자동 넘김을 다시 켜는 경우
      auto.paused = false;
      try { localStorage.setItem(AUTO_PAUSED_KEY, '0'); } catch (e) {}
      if (auto.remain <= 0) auto.remain = AUTO_SECONDS * 1000;
      autoRun();
      return;
    }
    // 멈춤 — 남은 시간을 붙잡아 둔다 (다음 결과에도 적용되는 설정으로 저장)
    auto.paused = true;
    try { localStorage.setItem(AUTO_PAUSED_KEY, '1'); } catch (e) {}
    if (auto.running) auto.remain = Math.max(1, auto.deadline - Date.now());
    autoClear();
    autoPausedState();
  }

  /* ── 플레이 화면 ── */
  // 상태바 나이 줄 — 1세는 '생후 N개월' / '돌 (12개월)'로 적는다(Life.ageMonthParts)
  function setAgeLabels() {
    if (!state) return;
    var p = Life.ageMonthParts(state.age, state.month);
    $('ageLabel').textContent = p.age;
    $('dayLabel').textContent = p.day;
    var host = $('ageLabel').parentNode;
    if (host) host.classList.toggle('no-dot', !p.dot);
  }

  function renderGame() {
    autoClear();
    if (!state) return;
    missionFlash = false;
    $('whoName').textContent = state.name;
    setAgeLabels();
    $('logCount').textContent = state.history.length;
    renderStats();
    renderEvent(false);
    renderRewards();
    $('advanceBtn').textContent = advanceLabel();
    $('advanceBtn').disabled = !(state.current && state.current.chosen !== null);
  }

  // 기록에 없는 능력치(역량·행운이 없던 시절의 전당 기록)는 '-' 로 보여준다
  function statNum(v) { return typeof v === 'number' && !isNaN(v) ? Math.round(v) : '-'; }

  function renderStats() {
    var box = $('stats');
    box.innerHTML = Life.STATS.map(function (st) {
      var v = state.stats[st.key];
      var pct = Life.statPct(st.key, v);
      // 체력이 위험 구간이면 눈에 보이게 붉게 — 경고 토스트를 놓쳐도 알아보게
      var danger = st.key === 'hp' && v <= Life.healthThresholdOf(state.age).dangerHp;
      var barColor = (st.key === 'asset' && v < 0) ? ';background:#c2413a'
        : (danger ? ';background:#c2413a' : '');
      return '<div class="stat' + (danger ? ' danger' : '') + '" data-key="' + st.key + '">' +
        '<div class="stat-label">' + (danger ? '⚠️ ' : '') + st.label + '</div>' +
        '<div class="stat-val">' + esc(Life.displayStat(st.key, v)) + '</div>' +
        '<div class="stat-bar"><i style="width:' + pct.toFixed(1) + '%' + barColor + '"></i></div>' +
        '</div>';
    }).join('');
    // 목표 HUD 도 같은 값에서 나온다 — 능력치를 다시 그릴 때 늘 같이 갱신
    renderGoalHud();
  }

  /* ── 🎯 이번 생의 목표 HUD ──
     상단 상태바 바로 아래 한 줄 — 지금 고른 목표와 달성률이 늘 보인다.
     누르면 중간 점검과 같은 카드가 열려 페이스·예상 등급을 자세히 본다. */
  function goalNowText(p) {
    var cur = Life.goalAmountText(p.key, p.cur);
    var tgt = Life.goalAmountText(p.key, p.target);
    var noun = p.noun || p.name;
    if (p.key === 'score') return '지금 인생 점수 ' + cur + ' · 목표 ' + tgt;
    if (p.key === 'asset') return '지금 재산 ' + cur + ' · 목표 ' + tgt;
    return '지금 ' + noun + ' ' + cur + ' · 목표 ' + tgt;
  }

  function renderGoalHud() {
    var host = $('goalHud');
    if (!host || !state || !Life.goalPace) return;
    var pace = Life.goalPace(state);
    if (!pace) {
      // 🕊️ 자유 — 목표 없이 인생 점수(등급)만 보여 준다
      var score = Life.lifeScore(state.stats);
      var free = Life.scoreGrade(score);
      host.dataset.pace = 'free';
      host.innerHTML =
        '<span class="gh-tag">🕊️ 자유</span>' +
        '<span class="gh-name">인생 점수 ' + Math.round(score) + '점</span>' +
        '<span class="gh-bar"><i style="width:' + Math.max(3, Math.min(100, score)).toFixed(1) + '%"></i></span>' +
        '<span class="gh-pct">' + esc(free.grade) + '등급</span>';
      host.setAttribute('aria-label', '이번 생 목표 — 없음(자유) · 지금 인생 등급 ' + free.grade + ' ' + free.label);
      return;
    }
    var p = pace.progress;
    host.dataset.pace = pace.level;
    host.innerHTML =
      '<span class="gh-tag">🎯 이번 생</span>' +
      '<span class="gh-name">' + esc(p.aim) + '</span>' +
      '<span class="gh-bar"><i style="width:' + Math.max(2, p.pct).toFixed(1) + '%"></i></span>' +
      '<span class="gh-pct">' + (p.done ? '달성 ✓' : Math.round(p.pct) + '%') + '</span>';
    host.setAttribute('aria-label', '이번 생 목표 ' + p.aim + ' · ' + Math.round(p.pct) + '퍼센트 · ' + Life.goalPaceText(pace));
  }

  function pulseStats(deltas) {
    Object.keys(deltas || {}).forEach(function (k) {
      var node = document.querySelector('.stat[data-key="' + k + '"]');
      if (!node) return;
      node.classList.add('pulse');
      setTimeout(function () { node.classList.remove('pulse'); }, 700);
    });
  }

  function badgeDelta(k, v) {
    var up = v > 0;
    var label = LABEL[k] || k;
    var amount = k === 'asset'
      ? (up ? '+' : '-') + Life.formatAsset(Math.abs(v))
      : (up ? '+' : '') + v;
    return '<span class="delta ' + (up ? 'up' : 'down') + '">' + label + ' ' + amount + '</span>';
  }

  function autoRowHtml() {
    return '<div class="auto-row" id="autoRow" data-mode="run">' +
      '<span class="auto-chip" id="autoChip"><span class="auto-label" id="autoLabel">' +
        '<span id="autoNum">' + AUTO_SECONDS + '</span>초 후 다음 턴</span></span>' +
      '<button type="button" class="auto-pause" id="autoPause" aria-pressed="false">⏸ 일시정지</button>' +
      '</div>' +
      '<div class="auto-bar"><i id="autoFill"></i></div>';
  }

  /* ═════════ 성장 아바타 · 말풍선 · 단기 미션 ═════════
     능력치 줄 아래(사건 카드 위)에 한 줄로 붙는다.
     · 아바타는 인라인 SVG(assets/avatar.js) — 나이대·표정·소품이 지금 상태를 따른다
     · 말풍선은 나이대·능력치·직전 선택 결과를 한두 줄로 말한다
     · 미션은 나이대마다 하나, 진행률은 지금 능력치에서 바로 계산한다 */
  var lastBandId = null;
  var missionFlash = false;

  function avatarCardHtml() {
    if (!window.LifeAvatar || !state) return '';
    var A = window.LifeAvatar;
    var band = A.bandOf(state.age);
    var m = A.mission(state);
    var line = A.speech(state, { justDone: missionFlash });
    var animate = band.id !== lastBandId;
    lastBandId = band.id;
    var pct = m.done ? 100 : Math.max(3, Math.min(100, m.pct));
    return '<section class="avatar-card' + (animate ? ' bandup' : ' noanim') + (m.done ? ' done' : '') +
      (missionFlash ? ' flash' : '') + '" id="avatarCard" aria-label="성장 아바타">' +
      '<div class="av-tile">' + A.svg(state) + '</div>' +
      '<div class="av-body">' +
        '<div class="av-bubble"><span>' + esc(line) + '</span></div>' +
        '<div class="av-mission" id="avMission" data-done="' + (m.done ? '1' : '0') + '"' +
          ' aria-label="' + esc(m.label + ' ' + m.goal + ' ' + (m.done ? '달성' : m.pct + '퍼센트')) + '">' +
          '<span class="am-chip">⭐ ' + esc(m.label) + '</span>' +
          '<span class="am-goal">' + esc(m.goal) + '</span>' +
          '<span class="am-pct">' + (m.done ? '달성 ✓' : (m.inDebt ? m.curText : m.pct + '%')) + '</span>' +
          '<span class="am-bar"><i style="width:' + pct.toFixed(1) + '%"></i></span>' +
        '</div>' +
      '</div>' +
      '</section>';
  }

  /* 능력치 팝업 — 바뀐 카드 바로 위에서 +5 / -15만 이 떠올랐다 사라진다 */
  function deltaText(k, v) {
    var abs = Math.abs(v);
    if (k === 'asset') {
      var t = window.LifeAvatar ? window.LifeAvatar.manText(abs) : Math.abs(Math.round(v)) + '만';
      return (v > 0 ? '+' : '−') + t;
    }
    return (v > 0 ? '+' : '−') + Math.round(abs);
  }

  function popStatDeltas(deltas, delay) {
    Object.keys(deltas || {}).forEach(function (k) {
      var v = deltas[k];
      if (!v) return;
      var wait = delay || 0;
      var run = function () {
        var cell = document.querySelector('.stat[data-key="' + k + '"]');
        if (!cell) return;
        var el = document.createElement('span');
        el.className = 'stat-pop ' + (v > 0 ? 'up' : 'down') + (k === 'asset' ? ' money' : '') + (wait ? ' late' : '');
        el.textContent = deltaText(k, v);
        el.setAttribute('aria-hidden', 'true');
        cell.appendChild(el);
        setTimeout(function () { if (el.parentNode) el.remove(); }, 1100);
      };
      if (wait) setTimeout(run, wait); else run();
    });
  }

  /* 아바타 카드만 다시 그린다 — 회복처럼 사건 카드는 그대로 두고 상태만 바뀔 때 */
  function refreshAvatar() {
    var el = $('avatarCard');
    if (!el || !window.LifeAvatar || !state) return;
    var host = document.createElement('div');
    host.innerHTML = avatarCardHtml();
    var next = host.firstElementChild;
    if (next && el.parentNode) el.parentNode.replaceChild(next, el);
  }

  /* 미션 달성 검사 — 새로 달성했으면 보너스를 주고 축하 토스트를 띄운다 */
  function checkMissionNow() {
    if (!window.LifeAvatar || !state) return null;
    var got = window.LifeAvatar.checkMission(state);
    if (!got) return null;
    missionFlash = true;
    if (window.Sfx) window.Sfx.mission();
    toast('⭐ ' + got.label + ' 달성! ' + got.bonusLabel + ' 보너스');
    if (navigator.vibrate) { try { navigator.vibrate([10, 40, 14]); } catch (e) {} }
    // 🎯 목표 달성 = 기분 좋은 순간 — 앱(1.0.1+)에서만, 기기당 한 번 평점 창을 청한다
    maybeAskReview();
    return got;
  }

  /* 앱 평점 — 성인이 되어 무언가 해낸 순간(20세 이후)에 한 번.
     웹·1.0.0 앱에서는 requestAppReview 가 없거나 storeReview 가 없어 아무 일도 없다. */
  function maybeAskReview() {
    if (typeof window.requestAppReview !== 'function') return;
    if (!state || state.age < 20) return;
    window.requestAppReview();
  }

  function renderEvent(animate, fresh) {
    var ev = Life.currentEvent(state);
    if (!ev) return;
    var stage = Life.stageOf(state.age);
    var chosen = state.current ? state.current.chosen : null;
    var isChosen = chosen !== null && chosen !== undefined;
    var boom = Life.boomerangOf(state, ev);

    var badges = '<span class="badge age">' + Life.ageMonthLabel(state.age, state.month) + '</span>';
    if (ev.__fastGap) badges += '<span class="badge span">⏩ ' + esc(spanText(state.current.span).replace('이 지났습니다', '')) + ' 압축</span>';
    else if (state.current && state.current.span > 1) badges += '<span class="badge span">⏩ ' + esc(state.current.span) + '개월</span>';
    if (ev.cameo) badges += '<span class="badge cameo">🧬 이전 회차 인물</span>';
    if (ev.boomerang) badges += '<span class="badge boom">🪃 과거의 부메랑</span>';
    if (ev.milestone) badges += '<span class="badge milestone">★ 마일스톤</span>';
    badges += '<span class="badge place">' + esc(ev.place || stage.name) + '</span>';

    var boomHtml = '';
    if (ev.boomerang) {
      boomHtml = '<div class="boom-note">' +
        (boom
          ? '<div class="boom-when">🪃 <b>' + Life.ageMonthLabel(boom.age, boom.month) + '</b>의 선택이 돌아왔습니다</div>' +
            '<p class="boom-choice">‘' + esc(boom.choice) + '’</p>'
          : '<div class="boom-when">🪃 오래전의 선택이 돌아왔습니다</div>') +
        (ev.boomerangNote ? '<p class="boom-line">' + esc(ev.boomerangNote) + '</p>' : '') +
        '</div>';
    }

    var title = typeof ev.title === 'function' ? ev.title(state) : ev.title;
    var text = typeof ev.text === 'function' ? ev.text(state) : ev.text;
    var choices = ev.choices.map(function (c, i) {
      var label = typeof c.label === 'function' ? c.label(state) : c.label;
      var dim = isChosen && chosen !== i ? ' dim' : '';
      var sel = isChosen && chosen === i ? ' chosen' : '';
      return '<button type="button" class="choice' + dim + sel + '" data-i="' + i + '"' +
        (isChosen ? ' disabled' : '') + '>' +
        '<span class="num">' + (i + 1) + '</span><span>' + esc(label) + '</span></button>';
    }).join('');

    var resultHtml = '';
    if (isChosen) {
      var deltas = state.current.deltas || {};
      var deltaKeys = Object.keys(deltas);
      resultHtml =
        '<div class="result">' +
        '<div class="result-label">결과</div>' +
        '<p class="result-text">' + esc(state.current.result) + '</p>' +
        (deltaKeys.length
          ? '<div class="deltas">' + deltaKeys.map(function (k) { return badgeDelta(k, deltas[k]); }).join('') + '</div>'
          : '<div class="deltas"><span class="delta up">변화 없음</span></div>') +
        (fresh ? autoRowHtml() : '<p class="next-hint">아래 버튼으로 다음 달로 넘어가세요</p>') +
        '</div>';
    }

    $('stageInner').innerHTML =
      avatarCardHtml() +
      '<article class="event-card' + (animate ? '' : ' noanim') + '" id="eventCard">' +
      '<div class="card-badges">' + badges + '</div>' +
      '<h2 class="card-title">' + esc(title) + '</h2>' +
      '<p class="card-text">' + esc(text).replace(/\n/g, '<br>') + '</p>' +
      (ev.cameo ? cameoNoteHtml() : '') +
      boomHtml +
      '<div class="choices' + (isChosen ? ' locked' : '') + '" id="choices">' + choices + '</div>' +
      resultHtml +
      '</article>';

    renderLifeBar();

    if (!isChosen) {
      $('choices').addEventListener('click', function (e) {
        var btn = e.target.closest('.choice');
        if (!btn || btn.disabled) return;
        pickChoice(Number(btn.dataset.i));
      });
    }
  }

  /* 🧬 이전 회차 인물 안내줄 — 카드 위에 그 사람의 지난 인생 기록을 짧게 붙인다 */
  function cameoNoteHtml() {
    if (!Life.cameoNote) return '';
    var n = Life.cameoNote(state);
    if (!n) return '';
    return '<div class="cameo-note">' +
      '<div class="cameo-who">🧬 이전 인생의 기록 — <b>' + esc(n.name) + '</b>' +
        (n.rel && n.rel !== 'none' && n.relLabel ? ' · ' + esc(n.relLabel) : '') + '</div>' +
      (n.record ? '<p class="cameo-line">' + esc(n.record) + '</p>' : '') +
      '</div>';
  }

  /* 🍼 인생 진행도 — 이벤트 카드에서 빼내 하단 도크 바로 위에 붙박이로 그린다 */
  function renderLifeBar() {
    var host = $('lifeBar');
    if (!host || !state) return;
    host.innerHTML = stageNote(Life.stageOf(state.age));
  }

  function stageNote(stage) {
    var lifePct = Math.min(100, Math.max(1, ((state.age - 1 + (state.month - 1) / 12) / (Life.END_AGE - 1)) * 100));
    return '<div class="stage-note">' +
      '<span>' + stage.emoji + ' ' + esc(stage.name) + '</span>' +
      '<span class="sn-bar"><i style="width:' + lifePct.toFixed(1) + '%"></i></span>' +
      '<span>' + state.age + ' / ' + Life.END_AGE + '세</span>' +
      '</div>';
  }

  function pickChoice(index) {
    if (!state) return;
    if (window.Sfx) window.Sfx.pick();
    var ev = Life.currentEvent(state);
    var choice = ev && ev.choices ? ev.choices[index] : null;
    // 미니 승부가 붙은 선택지는 먼저 승부를 본다 (이때는 결과가 아직 없으므로 자동 넘김 타이머도 없다)
    if (choice && choice.mini && window.MiniGame) {
      autoClear();
      window.MiniGame.open(choice.mini, state, function (win) {
        resolveChoice(index, win);
      });
      return;
    }
    resolveChoice(index, null);
  }

  function resolveChoice(index, miniWin) {
    var res = Life.choose(state, index, typeof miniWin === 'boolean' ? { miniWin: miniWin } : undefined);
    if (!res) return;
    if (window.Sfx) {
      if (miniWin === true) window.Sfx.win();
      else if (miniWin === false) window.Sfx.lose();
      else window.Sfx.deltas(res.deltas);
    }
    var mission = checkMissionNow();
    Life.save(state);
    renderStats();
    pulseStats(res.deltas);
    popStatDeltas(res.deltas);
    if (mission) popStatDeltas(mission.deltas, 420);
    renderEvent(true, true);
    missionFlash = false;
    renderRewards();
    $('advanceBtn').disabled = false;
    $('logCount').textContent = state.history.length;
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }
    autoArm();
    revealResult();
    checkTitles();
  }

  // 결과가 화면 밖으로 밀렸으면 결과·카운트다운이 보이게 스크롤한다
  function revealResult() {
    setTimeout(function () {
      var stage = $('stage'), row = $('autoRow');
      if (!stage || !row) return;
      var sr = stage.getBoundingClientRect();
      var rr = row.getBoundingClientRect();
      if (rr.bottom > sr.bottom - 10) {
        stage.scrollTop = stage.scrollTop + (rr.bottom - sr.bottom) + 26;
      }
    }, 60);
  }

  /* ── 보상형 광고 ── */
  var REWARD_HINT = {
    undo: '지금은 되돌릴 선택이 없어요',
    reroll: '선택을 하기 전에만 다시 뽑을 수 있어요',
    rerollMilestone: '중요한 사건은 다시 뽑을 수 없어요',
    rerollLimit: '다시 뽑기는 한 판에 5회까지예요',
    heal: '체력·멘탈이 30 이하일 때 쓸 수 있어요'
  };

  /* ── 보상형 광고 · 앱 스위치 ──
     두 가지 경우에만 「광고 보고 …」로 연다.
       · iOS 앱 1.0.1+ (window.__LIFETURN_NATIVE__.rewardedAd === true) — AdMob 보상형 광고
       · assets/config.js 의 SHOW_ADS_PROTOTYPE === true — 웹에서 3초 모달로 흥내내던 프로토타입
     둘 다 아니면(지금 웹 기본값 · 1.0.0 앱) 광고 지면 없이 바로 쓸 수 있다(무료). */
  function adsOn() {
    if (window.LifeFlags && window.LifeFlags.SHOW_ADS_PROTOTYPE) return true;
    var n = window.__LIFETURN_NATIVE__;
    return !!(n && n.rewardedAd);
  }

  /* 하단 스폰서 배너는 프로토타입(SHOW_ADS_PROTOTYPE)에서만 — 앱 1.0.1 에는 진짜 광고판을 두지 않는다 */
  function prototypeAds() {
    return !!(window.LifeFlags && window.LifeFlags.SHOW_ADS_PROTOTYPE);
  }

  function renderRewards() {
    var bar = $('rewardBar');
    if (!bar || !state) return;
    var r = Life.rewardState(state);
    var undo = $('rewardUndo'), reroll = $('rewardReroll'), heal = $('rewardHeal');
    var free = !adsOn();

    undo.disabled = !r.canUndo;
    undo.querySelector('.rb-sub').textContent = r.canUndo
      ? (free ? '1턴 전으로' : '광고 보고 1턴 전으로')
      : '기록 없음';

    reroll.disabled = !r.canReroll;
    var rerollSub;
    if (r.canReroll) {
      rerollSub = (free ? '다른 사건으로' : '광고 보고 다시 뽑기') + ' (' + r.rerollLeft + '회)';
    } else if (r.rerollBlock === 'milestone') rerollSub = '중요한 사건';
    else if (r.rerollBlock === 'limit') rerollSub = '이번 판 소진';
    else rerollSub = '지금은 불가';
    reroll.querySelector('.rb-sub').textContent = rerollSub;

    heal.disabled = !r.canHeal;
    var healSub = heal.querySelector('.rb-sub');
    if (r.healLeft <= 0) healSub.textContent = '이번 판 소진';
    else if (r.canHeal) {
      healSub.textContent = (free ? '+' : '광고 보고 +') + r.healAmount + ' (' + r.healLeft + '회 남음)';
    } else healSub.textContent = '체력·멘탈 ' + r.healThreshold + ' 이하';
  }

  function requestReward(kind) {
    if (!state) return;
    autoClear();
    var r = Life.rewardState(state);
    var ok = kind === 'undo' ? r.canUndo : kind === 'reroll' ? r.canReroll : r.canHeal;
    if (!ok) {
      var hint = REWARD_HINT[kind];
      if (kind === 'reroll' && r.rerollBlock === 'milestone') hint = REWARD_HINT.rerollMilestone;
      if (kind === 'reroll' && r.rerollBlock === 'limit') hint = REWARD_HINT.rerollLimit;
      toast(hint || '지금은 쓸 수 없어요');
      return;
    }
    // 광고 지면을 감춘 상태에서는 광고 모달 없이 바로 적용한다.
    if (!adsOn()) { applyReward(kind); return; }
    if (typeof window.showRewardedAd !== 'function') { toast('광고 모듈을 찾지 못했습니다'); return; }
    window.showRewardedAd(kind, applyReward);
  }

  function applyReward(kind) {
    if (!state) return;
    autoClear();
    if (kind === 'undo') {
      var ev = Life.undo(state);
      Life.save(state);
      if (!ev) { toast('되돌릴 기록이 없습니다'); renderRewards(); return; }
      renderGame();
      setAgeLabels();
      $('logCount').textContent = state.history.length;
      $('advanceBtn').disabled = true;
      toast('⏪ 직전 선택을 되돌렸습니다');
      return;
    }
    if (kind === 'reroll') {
      var next = Life.reroll(state);
      Life.save(state);
      if (!next) { toast('다른 사건을 찾지 못했습니다'); return; }
      renderStats();
      renderEvent(true);
      renderRewards();
      $('advanceBtn').disabled = true;
      $('stage').scrollTop = 0;
      toast('🎲 다른 사건이 나타났습니다');
      return;
    }
    if (kind === 'heal') {
      var res = Life.heal(state);
      Life.save(state);
      if (!res) { toast('지금은 회복할 수 없습니다'); return; }
      var mission = checkMissionNow();
      Life.save(state);
      renderStats();
      pulseStats({ hp: 1, mental: 1 });
      popStatDeltas({ hp: res.hp, mental: res.mental });
      if (mission) popStatDeltas(mission.deltas, 420);
      refreshAvatar();
      missionFlash = false;
      renderRewards();
      toast('💊 체력 +' + res.hp + ' · 멘탈 +' + res.mental + ' (남은 ' + res.left + '회)');
    }
  }

  var BANNER_KEY = 'lifeTurnSim.bannerClosed';
  function initAdZone() {
    var zone = $('adZone');
    var modal = $('adModal');
    if (modal) { modal.hidden = true; modal.setAttribute('aria-hidden', 'true'); }
    if (!zone) return;
    // 프로토타입 광고를 감춘 상태 — 배너·모달 모두 내보내지 않는다.
    if (!prototypeAds()) {
      zone.hidden = true;
      return;
    }
    var closed = false;
    try { closed = localStorage.getItem(BANNER_KEY) === '1'; } catch (e) {}
    zone.hidden = closed;
    var btn = $('adZoneClose');
    if (btn) {
      btn.addEventListener('click', function () {
        zone.hidden = true;
        try { localStorage.setItem(BANNER_KEY, '1'); } catch (e) {}
        toast('배너를 접었습니다 (아래 버튼은 그대로)');
      });
    }
  }

  /* ── 🗑️ 계정 및 클라우드 기록 삭제(회원탈퇴) ──
     App Store 5.1.1(v) — 계정을 만드는 앱은 앱 안에서 삭제할 수 있어야 한다.
     명예의 전당 상단(로그인 상태바)에 로그인했을 때만 보이는 버튼을 두고,
     2단계 확인(설명 → 「삭제」 입력)을 거친 뒤 CloudSync.deleteAccount() 로 지운다. */
  var ACCT_WORD = '삭제';

  function signedIn() {
    try { return !!(window.CloudSync && window.CloudSync.session()); } catch (e) { return false; }
  }

  function updateAcctRow() {
    var row = $('acctRow');
    if (row) row.hidden = !signedIn();
    updateAdminLink();
  }

  /* 📊 어드민 링크 — 관리자 이메일로 로그인했을 때만 보인다.
     실제 통계는 /admin.html 이 서버(DB 함수)에서 다시 확인하므로, 여기서는 보여 줄지만 정한다. */
  function updateAdminLink() {
    var link = $('adminLink');
    if (!link) return;
    var email = '';
    try {
      email = window.CloudSync && typeof window.CloudSync.email === 'function' ? window.CloudSync.email() : '';
    } catch (e) { email = ''; }
    var ok = false;
    try {
      ok = !!(window.LifeVisits && window.LifeVisits.isAdmin(email));
    } catch (e) { ok = false; }
    link.hidden = !ok;
  }

  function openAcct() {
    var m = $('acctModal');
    if (!m) return;
    var step2 = $('amStep2');
    if (step2) step2.hidden = true;
    if ($('amNext')) { $('amNext').hidden = false; $('amNext').disabled = false; $('amNext').textContent = '계속'; }
    if ($('amConfirm')) { $('amConfirm').hidden = true; $('amConfirm').disabled = true; $('amConfirm').textContent = '모두 삭제'; }
    if ($('amWord')) $('amWord').value = '';
    if ($('amError')) { $('amError').hidden = true; $('amError').textContent = ''; }
    var fine = $('amFine');
    if (fine) fine.hidden = false;
    m.hidden = false;
    m.setAttribute('aria-hidden', 'false');
    if ($('amNext')) $('amNext').focus();
  }

  function closeAcct() {
    var m = $('acctModal');
    if (!m) return;
    m.hidden = true;
    m.setAttribute('aria-hidden', 'true');
  }

  function acctNext() {
    if ($('amStep2')) $('amStep2').hidden = false;
    if ($('amNext')) $('amNext').hidden = true;
    var go = $('amConfirm');
    if (go) { go.hidden = false; go.disabled = true; }
    var input = $('amWord');
    if (input) { input.value = ''; input.focus(); }
  }

  function acctError(msg) {
    var e = $('amError');
    if (!e) { toast(msg); return; }
    e.textContent = msg;
    e.hidden = false;
  }

  function acctConfirm() {
    var word = $('amWord') ? $('amWord').value.trim() : '';
    if (word !== ACCT_WORD) { acctError('확인을 위해 「' + ACCT_WORD + '」를 입력해 주세요'); return; }
    if (!window.CloudSync || typeof window.CloudSync.deleteAccount !== 'function') {
      acctError('지금은 삭제할 수 없습니다 · 잠시 뒤 다시 시도해 주세요');
      return;
    }
    var go = $('amConfirm');
    if (go) { go.disabled = true; go.textContent = '지우는 중…'; }
    if ($('amNext')) $('amNext').disabled = true;
    window.CloudSync.deleteAccount().then(function (out) {
      var msg = out && out.accountDeleted
        ? '🗑️ 계정과 인생 한 턴 기록을 모두 삭제했습니다'
        : '🗑️ 인생 한 턴 기록을 모두 삭제했습니다 · 다른 앱에서 쓰는 계정은 그대로 두었습니다';
      try { localStorage.setItem(FLASH_KEY, msg); } catch (e) {}
      closeAcct();
      setTimeout(function () { try { location.reload(); } catch (e) { showScreen('start'); renderStart(); } }, 250);
    }).catch(function (e) {
      if (go) { go.disabled = false; go.textContent = '모두 삭제'; }
      if ($('amNext')) $('amNext').disabled = false;
      acctError('지우지 못했습니다 · ' + ((e && e.message) || '잠시 뒤 다시 시도해 주세요'));
    });
  }

  function bindAcct() {
    var del = $('acctDel');
    if (del) del.addEventListener('click', openAcct);
    if ($('amClose')) $('amClose').addEventListener('click', closeAcct);
    if ($('amCancel')) $('amCancel').addEventListener('click', closeAcct);
    if ($('amNext')) $('amNext').addEventListener('click', acctNext);
    if ($('amConfirm')) $('amConfirm').addEventListener('click', acctConfirm);
    if ($('amWord')) {
      $('amWord').addEventListener('input', function () {
        var go = $('amConfirm');
        if (go) go.disabled = $('amWord').value.trim() !== ACCT_WORD;
      });
      $('amWord').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); if (!$('amConfirm').disabled) acctConfirm(); }
      });
    }
    var m = $('acctModal');
    if (m) {
      m.addEventListener('click', function (e) { if (e.target === m) closeAcct(); });
    }
    updateAcctRow();
  }

  function timewarp(text) {
    var node = document.querySelector('.timewarp');
    if (!node) {
      node = document.createElement('div');
      node.className = 'timewarp';
      node.innerHTML = '<span></span>';
      $('app').appendChild(node);
    }
    var label = node.querySelector('span');
    if (label) label.textContent = text || '한 달이 지났습니다';
    node.classList.remove('run');
    void node.offsetWidth;
    node.classList.add('run');
  }

  /* 진행하기 버튼 이름 — 빠른 모드는 카드 하나가 덮는 기간을 그대로 알려 준다 */
  function advanceLabel() {
    if (!state) return '다음 1개월 진행하기 →';
    if (state.mode !== 'fast') return '다음 1개월 진행하기 →';
    var n = Life.fastStrideOf(state.age);
    var span = n >= 24 ? '2년' : n >= 12 ? '1년' : n + '개월';
    return '⚡ 다음 ' + span + ' 진행하기 →';
  }
  function spanText(months) {
    if (!months || months <= 1) return '한 달이 지났습니다';
    if (months >= 24) return Math.round(months / 12) + '년이 지났습니다';
    return months + '개월이 지났습니다';
  }

  /* ═════════ 🎯 중간 점검 카드 (20 · 40 · 60세) ═════════
     유저 피드백 — "목적지가 없이 설문조사 같다".
     나이 마디마다 목표 진행률·페이스·예상 등급을 짧게 보여 주고, 버튼 하나로 바로 이어서 논다.
     HUD 를 누를 때도 같은 카드가 열린다(이때는 '이번 생 목표'라는 머리). */
  function goalGradeLine() {
    var score = Life.lifeScore(state.stats);
    var peer = Life.peerScoreAt ? Life.peerScoreAt(state.age) : null;
    if (peer !== null && peer !== undefined) {
      var diff = Math.round(score - peer);
      return '🏁 같은 나이 평균 <b>' + Math.round(peer) + '점</b> · 지금 <b>' + Math.round(score) + '점</b>' +
        (diff >= 0 ? ' (' + diff + '점 앞섬)' : ' (' + Math.abs(diff) + '점 뒤짐)');
    }
    var gr = Life.scoreGrade(score);
    return '🏁 지금 상태로 결산하면 <b>' + esc(gr.grade) + '등급 · ' + esc(gr.label) + '</b>';
  }

  function openCheckpoint(age) {
    if (!state || !$('cpModal')) return;
    var pace = Life.goalPace(state);
    var finalAge = Math.min(state.age, Life.END_AGE);
    var kicker = age
      ? age + '세 · 중간 점검'
      : Life.ageMonthLabel(state.age, state.month) + ' · 이번 생 목표';
    $('cpKicker').textContent = kicker;

    if (!pace) {
      // 자유 — 목표 없이도 지금 위치만 알려 준다
      var score = Math.max(0, Math.min(100, Life.lifeScore(state.stats)));
      $('cpTitle').textContent = '🕊️ 자유로운 인생';
      $('cpPct').textContent = Math.round(score) + '점';
      $('cpFill').style.width = Math.max(3, score).toFixed(1) + '%';
      $('cpNote').textContent = '목표 없이 마음 가는 대로 · 지금 인생 점수 ' + Life.goalAmountText('score', score);
      $('cpPace').textContent = finalAge >= 65 ? '마무리가 가까워요. 지금대로면 이 점수로 결산합니다.' : '목표 없이도 괜찮아요. 어떤 인생이든 도감에 남습니다.';
      $('cpPace').className = 'cp-pace on';
    } else {
      var p = pace.progress;
      $('cpTitle').textContent = p.emoji + ' ' + p.aim;
      $('cpPct').textContent = p.done ? '달성 ✓' : Math.round(p.pct) + '%';
      $('cpFill').style.width = Math.max(2, p.pct).toFixed(1) + '%';
      var leftText = Life.goalAmountText(p.key, p.left);
      var leftRounded = p.key === 'asset' ? Math.round(p.left) : Math.round(p.left * 10) / 10;
      $('cpNote').textContent = goalNowText(p) + (p.done ? ' · 이미 넘었습니다'
        : (leftRounded < 1 ? ' · 거의 다 왔어요' : ' · ' + leftText + ' 남음'));
      $('cpPace').textContent = Life.goalPaceText(pace);
      $('cpPace').className = 'cp-pace ' + pace.level;
    }
    $('cpHint').innerHTML = goalGradeLine() + (finalAge >= Life.END_AGE - 5 ? ' · 곧 결산' : '');
    $('cpGo').textContent = finalAge >= Life.END_AGE - 5 ? '계속 살기 →' : '계속 살아가기 →';
    $('cpModal').hidden = false;
    $('cpModal').setAttribute('aria-hidden', 'false');
    if (window.Sfx) window.Sfx.pick();
  }

  function closeCheckpoint() {
    if (!$('cpModal')) return;
    $('cpModal').hidden = true;
    $('cpModal').setAttribute('aria-hidden', 'true');
  }

  function advance() {
    autoClear();
    if (!state || !state.current || state.current.chosen === null) return;
    if (window.Sfx) window.Sfx.turn();
    var prevAge = state.age;
    var res = Life.advance(state);
    if (!res.ok) return;
    // 🎯 20·40·60세 마디를 막 넘었는가 — 졸업·엔딩 화면과는 겹치지 않는다
    var cpAge = (res.ended || res.graduation) ? 0 : Life.checkpointDue(prevAge, state.age, state);
    var mission = res.ended ? null : checkMissionNow();
    Life.save(state);

    if (res.ended) {
      if (res.health && res.health.ended) toast('💔 건강이 무너져 ' + state.age + '세에 인생이 끝났습니다');
      renderEnding(true); return;
    }

    setAgeLabels();
    $('logCount').textContent = state.history.length;

    // 졸업 결산 — 12개월차 턴을 마치고 다음 나이로 넘어간 순간
    // 새 화면은 '한 달이 지났습니다' 표시가 사라진 뒤에 그린다 — 회고 제목줄을 가리지 않게
    if (res.graduation) {
      timewarp(spanText(res.span));
      setTimeout(renderGrad, 600);
      return;
    }

    timewarp(spanText(res.span));
    var card = $('eventCard');
    if (card) card.classList.add('leaving');

    // 새 사건 카드는 전환 표시(0.58s)가 끝난 뒤에 그린다 — 선택지 1번을 덮지 않게
    setTimeout(function () {
      renderStats();
      if (mission) popStatDeltas(mission.deltas, 260);
      renderEvent(true);
      missionFlash = false;
      renderRewards();
      $('advanceBtn').disabled = true;
      $('advanceBtn').textContent = advanceLabel();
      $('stage').scrollTop = 0;
      if (res.birthday) {
        // 생일에는 그해 살림 장부(연 수지)를 같이 알려 준다 — 재산이 왜 늘고 줄었는지 보이게
        var msg = '🎂 ' + state.age + '세가 되었습니다';
        if (res.ledger && res.ledger.net) {
          var net = res.ledger.net;
          msg += ' · 연 수지 ' + (net > 0 ? '+' : '') + Life.formatAsset(net);
        }
        toast(msg);
      }
      // 몸의 경고 — 생일 안내보다 위험하다. 위험 구간이면 이쪽을 보여 준다
      var hh = res.health;
      if (hh && !res.ended) {
        if (hh.level === 'critical') {
          toast('💔 체력 ' + hh.hp + ' · 다음 한 달이 위험합니다 — 긴급 회복이나 휴식으로 살리세요');
        } else if (hh.level === 'danger') {
          toast('🚨 체력 ' + hh.hp + ' · 이대로면 인생이 여기서 끝납니다 (' + hh.burden + '/' + hh.limit + ')');
        } else if (hh.level === 'warn' && hh.changed) {
          toast('⚠️ 몸이 신호를 보냅니다 · 회복을 미루면 인생이 일찍 끝납니다');
        }
      }
      if (cpAge) {
        if (!Array.isArray(state.checkpoints)) state.checkpoints = [];
        if (state.checkpoints.indexOf(cpAge) === -1) {
          state.checkpoints.push(cpAge);
          Life.save(state);
          openCheckpoint(cpAge);
        }
      }
    }, 600);
  }

  /* ── 인생 일지 ── */
  function openSheet() {
    autoClear();
    var body = $('sheetBody');
    if (!state.history.length) {
      body.innerHTML = '<div class="tl-empty">아직 기록이 없습니다.<br>첫 선택을 하면 여기에 쌓입니다.</div>';
    } else {
      var html = '';
      var lastAge = null;
      state.history.forEach(function (item) {
        if (item.age !== lastAge) {
          if (lastAge !== null) html += '<div class="tl-birth">' + item.age + '세</div>';
          lastAge = item.age;
        }
        var dk = Object.keys(item.deltas || {});
        html += '<div class="tl-item">' +
          '<div class="tl-when">' + Life.ageMonthLabel(item.age, item.month) + (item.place ? ' · ' + esc(item.place) : '') +
            (item.cameo ? ' · 🧬 이전 회차' : '') + '</div>' +
          '<div class="tl-title">' + esc(item.title) + '</div>' +
          '<span class="tl-choice">' + esc(item.choice) + '</span>' +
          '<div class="tl-result">' + esc(item.result) + '</div>' +
          (dk.length ? '<div class="tl-deltas">' + dk.map(function (k) { return badgeDelta(k, item.deltas[k]); }).join('') + '</div>' : '') +
          '</div>';
      });
      body.innerHTML = html;
    }
    $('sheetSub').textContent = state.name + ' · ' + state.age + '세 · 기록 ' + state.history.length + '개';
    $('sheet').hidden = false;
    $('sheet').setAttribute('aria-hidden', 'false');
    $('overlay').hidden = false;
    body.scrollTop = body.scrollHeight;
  }

  function closeSheet() {
    $('sheet').hidden = true;
    $('sheet').setAttribute('aria-hidden', 'true');
    $('overlay').hidden = true;
  }

  /* ═════════════ 졸업 결산 화면 ═════════════ */
  function recallCard(lines, title, when) {
    return '<div class="recall-card">' +
      '<div class="recall-head"><span class="recall-kicker">회고</span><span class="recall-when">' + esc(when) + '</span></div>' +
      '<h3 class="recall-title">' + esc(title) + '</h3>' +
      '<div class="recall-body">' +
      lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') +
      '</div></div>';
  }

  /* 🧬 이전 회차의 인연 — 엔딩·요약에 함께 적는다 */
  function cameoEndHtml(c) {
    if (!c) return '';
    return '<div class="end-cameo">' +
      '<div class="ec-head">🧬 이전 회차의 인연</div>' +
      '<div class="ec-body"><b>' + esc(c.name) + '</b>' +
        (c.relLabel ? ' · ' + esc(c.relLabel) : '') + '</div>' +
      (c.record ? '<div class="ec-record">' + esc(c.record) + '</div>' : '') +
      '</div>';
  }

  function cmpRow(r, total) {
    var diffCls = r.diff === null ? '' : (r.diff >= 0 ? ' up' : ' down');
    var pct = Math.max(0, Math.min(100, r.pct));
    var avgPct = r.avgPct === null || r.avgPct === undefined ? null : Math.max(0, Math.min(100, r.avgPct));
    return '<div class="cmp-row' + (total ? ' total' : '') + '">' +
      '<div class="cmp-line">' +
        '<span class="cmp-label">' + esc(r.label) + '</span>' +
        '<span class="cmp-val">' + esc(r.disp) + '</span>' +
        (r.diffDisp ? '<span class="cmp-diff' + diffCls + '">' + esc(r.diffDisp) + '</span>' : '') +
        (r.top !== null ? '<span class="cmp-pct">상위 ' + r.top + '%</span>' : '') +
      '</div>' +
      '<div class="cmp-barrow">' +
        '<div class="cmp-bar"><i style="width:' + pct.toFixed(1) + '%"></i>' +
          (avgPct === null ? '' : '<u style="left:' + avgPct.toFixed(1) + '%"></u>') +
        '</div>' +
        (r.avgDisp ? '<span class="cmp-avg">평균 ' + esc(r.avgDisp) + '</span>' : '') +
      '</div>' +
    '</div>';
  }

  function renderGrad() {
    var info = Life.gradInfo(state);
    if (!info) { renderGame(); showScreen('play'); return; }
    var recall = Life.recall(state, 'grad');
    var def = info.def;

    var stats = '<div class="grad-stats">' + Life.STATS.map(function (st) {
      return '<div class="gs-cell"><span class="gs-label">' + st.label + '</span>' +
        '<b>' + esc(Life.displayStat(st.key, info.stats[st.key])) + '</b></div>';
    }).join('') + '</div>';

    var highlights = info.highlights.slice(0, 2).map(function (hl) {
      return '<div class="grad-memory"><span>' + Life.ageMonthLabel(hl.age, hl.month) +
        (hl.place ? ' · ' + esc(hl.place) : '') + '</span>' +
        '<b>' + esc(hl.title) + '</b></div>';
    }).join('');

    var tags = info.flags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');

    var hall = info.hall || { count: 0, rank: 1, best: null };
    var hallHtml = '<div class="grad-hall">' +
      '<div class="gh-head">🏆 명예의 전당 <span>' + esc(def.short) + '</span></div>' +
      '<div class="gh-rank">지금 기록이면 <b>' + hall.count + '명 중 ' + hall.rank + '위</b></div>' +
      (hall.best ? '<div class="gh-best">1위 ' + esc(hall.best.name) + ' · ' + Math.round(hall.best.score) + '점 · ' +
        esc(hall.best.title) + '</div>' : '') +
      '<button type="button" class="gh-link" id="gradHallBtn">전당 전체 보기 →</button>' +
      '</div>';

    var html =
      '<div class="grad-hero">' +
        (window.LifeAvatar ? '<div class="grad-avatar">' + window.LifeAvatar.svg({ age: info.age, gender: state.gender, stats: state.stats }) + '</div>' : '') +
        '<div class="gh-emoji">' + def.emoji + '</div>' +
        '<div class="grad-kicker">' + Life.ageMonthLabel(info.age, 12) + ' · ' + esc(def.short) + '</div>' +
        '<h2 class="grad-name">' + esc(def.name) + '</h2>' +
        '<p class="grad-sub">' + (def.sub ? esc(def.sub) : esc(info.stage.name) + ' ' + def.years + '년') + ' · 선택 ' + info.count + '개</p>' +
        stats +
      '</div>' +
      recallCard(recall, '그 시절의 나에게', info.age + '세 · ' + def.short) +
      (highlights || tags ? '<div class="grad-sec">이 시절의 기억</div>' +
        '<div class="grad-memories">' + highlights + '</div>' +
        (tags ? '<div class="tag-cloud grad-tags">' + tags + '</div>' : '') : '') +
      '<div class="grad-sec">또래와 비교하면</div>' +
      '<div class="cmp-card">' +
        '<p class="cmp-note">같은 시점에 졸업한 <b>' + (info.sampleSize ? info.sampleSize.toLocaleString('ko-KR') : '수백') +
          '명</b>의 평균과 비교했어요. 회색 선이 평균입니다.</p>' +
        info.rows.map(function (r) { return cmpRow(r, false); }).join('') +
        cmpRow(info.total, true) +
      '</div>' +
      hallHtml +
      '<div class="grad-actions">' +
        '<button type="button" class="btn primary big" id="gradRegister">🏆 여기서 졸업하고 명예의 전당에 등록하기</button>' +
        '<button type="button" class="btn outline" id="gradContinue">➡️ 계속 살기 (80세까지 도전)</button>' +
        '<p class="fine">등록하면 이 인생은 ' + esc(def.label) + '으로 마무리되고, 기록은 이 브라우저의 명예의 전당에 남습니다.</p>' +
      '</div>';

    $('gradScroll').innerHTML = html;
    showScreen('grad');
    $('gradScroll').scrollTop = 0;

    $('gradRegister').addEventListener('click', function () {
      var res = Life.graduate(state, true);
      if (!res || !res.ended) return;
      Life.save(state);
      toast('🏆 명예의 전당에 등록했습니다');
      renderEnding(true);
    });
    $('gradContinue').addEventListener('click', function () {
      Life.graduate(state, false);
      Life.save(state);
      showScreen('play');
      renderGame();
      toast(def.emoji + ' ' + def.short + '을 마치고 계속 살아갑니다');
    });
    $('gradHallBtn').addEventListener('click', function () { openHall('grad'); });
  }

  /* ═════════════ 명예의 전당 ═════════════ */
  var HALL_TAB_LABEL = { kindergarten: '유치원', elementary: '초등', middle: '중학', high: '고교', college: '대학', life80: '완주', life_health: '조기' };
  var HALL_TABS = [{ key: 'all', label: '전체' }]
    .concat(Life.GRADUATIONS.map(function (g) {
      return { key: g.key, label: HALL_TAB_LABEL[g.key] || g.short };
    }))
    .concat([{ key: 'life80', label: '완주' }, { key: 'life_health', label: '조기' }]);

  function openHall(from) {
    autoClear();
    hallReturn = from || screenName;
    updateAcctRow();
    renderHall();
    showScreen('hall');
  }

  function closeHall() {
    var back = hallReturn || 'start';
    hallReturn = 'start';
    if (back === 'play' && state) { showScreen('play'); renderGame(); return; }
    if (back === 'grad' && state && state.grad) { renderGrad(); return; }
    if (back === 'ending' && state) { renderEnding(lastEndingFinal); return; }
    showScreen('start');
    renderStart();
  }

  function renderHall() {
    // 보기 전환: 내 전당 | 🏆 전체 랭킹
    var viewBtns = $('hallViews') ? $('hallViews').querySelectorAll('.hall-view') : [];
    for (var i = 0; i < viewBtns.length; i++) {
      var onView = viewBtns[i].dataset.view === hallView;
      viewBtns[i].classList.toggle('active', onView);
      viewBtns[i].setAttribute('aria-selected', onView ? 'true' : 'false');
    }
    if ($('hallMineView')) $('hallMineView').hidden = hallView !== 'mine';
    if ($('hallGlobalView')) $('hallGlobalView').hidden = hallView !== 'global';
    if (hallView === 'global') {
      $('hallSub').textContent = '전체 유저 익명 랭킹' + globalCountNote(lgData);
      renderHallGlobal();
      return;
    }
    renderHallMine();
  }

  function renderHallMine() {
    var recs = Life.hallRecords();
    var mine = recs.filter(function (r) { return r.mine; });
    var bestMine = Life.hallBestMine();
    var list = hallTab === 'all' ? Life.hallSorted(recs) : Life.hallOf(hallTab);

    $('hallSub').textContent = '졸업·완주 기록 ' + recs.length + '건 · 내 기록 ' + mine.length + '건';

    if (window.TitleBook || window.CareerBook) {
      var tprog = window.TitleBook ? window.TitleBook.progress() : { got: 0, total: 0, pct: 0 };
      var jprog = window.CareerBook ? window.CareerBook.progress('job') : { got: 0, total: 0 };
      var bprog = window.CareerBook ? window.CareerBook.progress('bond') : { got: 0, total: 0 };
      $('hallTitles').innerHTML = '<span class="ht-emoji">📔</span>' +
        '<span class="ht-body"><b>인생 도감</b>' +
        '<span>칭호 ' + tprog.got + '/' + tprog.total + ' · 직업 ' + jprog.got + '/' + jprog.total +
          ' · 인연 ' + bprog.got + '/' + bprog.total + '</span></span>' +
        '<span class="ht-go">보기 →</span>';
      $('hallTitles').hidden = false;
    }

    $('hallTabs').innerHTML = HALL_TABS.map(function (t) {
      return '<button type="button" class="hall-tab' + (hallTab === t.key ? ' active' : '') +
        '" data-tab="' + t.key + '">' + esc(t.label) + '</button>';
    }).join('');

    var pin = '';
    if (bestMine) {
      var pinRank = Life.hallRank(bestMine.key, bestMine.score);
      pin = '<button type="button" class="hall-pin" id="hallPin">' +
        '<div class="hp-line"><span class="hp-badge">내 최고 기록</span>' +
          '<span class="hp-stage">' + esc(bestMine.stageLabel) + ' · ' + Math.round(bestMine.score) + '점</span></div>' +
        '<div class="hp-title">' + esc(bestMine.title) + '</div>' +
        '<div class="hp-meta">내 기록 ' + mine.length + '건 · 이 단계 ' + pinRank.count + '명 중 ' + pinRank.rank + '위 · 눌러서 보기 →</div>' +
        '</button>';
    }

    if (!list.length) {
      $('hallBody').innerHTML = pin + '<div class="hall-empty">아직 이 단계의 기록이 없습니다.<br>' +
        '졸업 결산에서 「명예의 전당에 등록하기」를 고르면 여기에 남습니다.</div>';
      bindPin(bestMine);
      return;
    }

    var rows = list.map(function (r, i) {
      var isBest = bestMine && r.id === bestMine.id;
      var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1);
      return '<div class="hall-row' + (r.mine ? ' mine' : '') + (isBest ? ' best' : '') + '">' +
        '<div class="hr-rank">' + medal + '</div>' +
        '<div class="hr-body">' +
          '<div class="hr-line1"><b>' + esc(r.name) + '</b>' +
            (r.mine ? '<span class="hr-mine">' + (isBest ? '내 최고 기록' : '내 기록') + '</span>' : '') +
            '<span class="hr-stage">' + esc(r.stageLabel) + '</span></div>' +
          '<div class="hr-title">' + esc(r.title) + '</div>' +
          (r.cameo ? '<div class="hr-cameo">🧬 ' + esc(r.cameo.name) + ' · ' + esc(r.cameo.relLabel || '') + '</div>' : '') +
          '<div class="hr-stats">체력 ' + statNum(r.stats.hp) + ' · 멘탈 ' + statNum(r.stats.mental) +
            ' · 매력 ' + statNum(r.stats.charm) + ' · 호감도 ' + statNum(r.stats.social) + '</div>' +
          '<div class="hr-stats">역량 ' + statNum(r.stats.intel) + ' · 행운 ' + statNum(r.stats.luck) +
            ' · 재산 ' + esc(Life.formatAsset(r.stats.asset || 0)) + '</div>' +
        '</div>' +
        '<div class="hr-score"><b>' + scoreText(r.score) + '</b>' +
          '<i class="g-' + String(r.grade || 'B').toLowerCase() + '">' + esc(r.grade || '-') + '</i>' +
          '<span>' + (r.top ? '상위 ' + r.top + '%' : '완주') + '</span></div>' +
        '</div>';
    }).join('');

    $('hallBody').innerHTML = pin + rows +
      '<p class="hall-fine">기본 기록은 게임 밸런스 시뮬레이션에서 뽑은 가상 인물의 기록입니다.<br>' +
      '내 기록은 이 브라우저에 저장됩니다 · Google로 로그인하면 기기 사이로 이어집니다.</p>';
    $('hallBody').scrollTop = 0;
    bindPin(bestMine);
  }

  function bindPin(bestMine) {
    var pin = $('hallPin');
    if (!pin || !bestMine) return;
    pin.addEventListener('click', function () {
      hallTab = bestMine.key;
      renderHall();
    });
  }

  /* ═════════════ 🏆 전체 랭킹 ═════════════
     로그인한 사람의 기록만 서버(life_sim_leaderboard)에 올라간다 — 캐릭터 이름·엔딩 칭호·
     점수·자산·나이·대수·시나리오뿐이고 이메일·실명은 보내지 않는다.
     로그인하지 않았어도 모두의 기록은 볼 수 있고, '내 기록'만 이 기기 최고 기록으로 비교한다. */
  function setHallView(view) {
    hallView = view === 'global' ? 'global' : 'mine';
    renderHall();
    if (hallView === 'global' && !lgData && !lgLoading) loadGlobal();
  }

  function loadGlobal() {
    var LB = window.Leaderboard;
    if (!LB || lgLoading) return;
    lgLoading = true;
    lgError = '';
    renderHallGlobal();
    LB.list(lgSort).then(function (data) {
      lgLoading = false;
      lgData = data || null;
      renderHallGlobal();
      if (hallView === 'global' && screenName === 'hall') {
        $('hallSub').textContent = '전체 유저 익명 랭킹' + globalCountNote(lgData);
      }
    }).catch(function (e) {
      lgLoading = false;
      lgError = (e && e.message) || '전체 랭킹을 불러오지 못했습니다';
      renderHallGlobal();
    });
  }

  /* 전체 랭킹 머리말 — 0명일 때도 어색하지 않게 */
  function globalCountNote(data) {
    if (!data || data.total == null) return '';
    var n = data.total || 0;
    return n > 0 ? ' · ' + n + '명 참가' : ' · 아직 0명 — 첫 참가자를 기다리는 중';
  }

  function scenarioShort(id) {
    try { return Life.scenarioOf(id).short || ''; } catch (e) { return ''; }
  }

  function renderHallGlobal() {
    var LB = window.Leaderboard;
    if (!LB) return;
    var signed = LB.signedIn();

    // 정렬 토글
    var btns = $('lgSorts') ? $('lgSorts').querySelectorAll('.lg-sort') : [];
    for (var i = 0; i < btns.length; i++) {
      var onSort = btns[i].dataset.sort === lgSort;
      btns[i].classList.toggle('active', onSort);
      btns[i].setAttribute('aria-pressed', onSort ? 'true' : 'false');
    }

    // 로그인했을 때만 이름·자동 등록 줄을 보여 준다
    $('lgTools').hidden = !signed;
    $('lgAutoRow').hidden = !signed;
    if (signed) {
      var input = $('lgNick');
      if (document.activeElement !== input) input.value = LB.nick();
      input.placeholder = LB.profileName() || '익명 플레이어';
      $('lgAuto').checked = LB.auto();
    }
    var pending = signed && typeof LB.pendingRecords === 'function' ? LB.pendingRecords(1).length : 0;
    $('lgActs').hidden = !signed || !pending;
    $('lgClear').hidden = !signed || !(typeof LB.sentCount === 'function' && LB.sentCount() > 0);

    var data = lgData;
    var best = LB.localBest();
    var me = (data && data.me) || null;
    var myScore = me && typeof me.best_score === 'number' ? me.best_score : (best ? best.score : null);
    var pct = null;
    if (me && me.top_percent != null) pct = me.top_percent;
    else if (myScore != null) pct = LB.localTopPercent(myScore);

    $('lgMeBadge').textContent = signed ? (me ? '내 최고' : '내 기록') : '이 기기 최고';
    $('lgMyScore').textContent = myScore == null ? '—' : scoreText(myScore);
    $('lgMyPct').textContent = pct == null ? '—' : '상위 ' + pct + '%';

    var sub;
    if (signed) {
      sub = (me && me.total)
        ? me.rank + '위 / 전체 ' + me.total + '명 · ' + LB.nick()
        : '아직 올린 기록이 없습니다 · 엔딩(졸업·80세 완주)에서 자동으로 올라갑니다';
    } else if (best) {
      sub = 'Google로 로그인하면 내 기록이 전체 랭킹에 오릅니다 · 지금은 이 기기 최고 기록과 비교합니다';
    } else {
      sub = 'Google로 로그인하면 내 기록이 전체 랭킹에 오릅니다 (위에서 로그인)';
    }
    $('lgMySub').textContent = sub;
    $('lgCount').textContent = data && data.total != null
      ? (data.total > 0 ? data.total + '명' : '아직 0명')
      : '—';

    var html;
    if (lgError) {
      html = '<div class="hall-empty">' + esc(lgError) + '<br>' +
        (signed ? '잠시 뒤 다시 열어 보세요.' : '로그인하지 않아도 모두의 기록은 볼 수 있습니다.') + '</div>';
    } else if (!data) {
      html = '<div class="hall-empty">전체 랭킹을 불러오는 중…</div>';
    } else if (!(data.entries || []).length) {
      html = '<div class="hall-empty">🏆 아직 등록된 기록이 없습니다.<br>' +
        (signed
          ? '<b>첫 번째 주인공</b>이 되어 보세요 — 인생을 마치면(졸업·80세 완주) 기록이 자동으로 올라갑니다.'
          : '<b>첫 번째 주인공</b>이 되어 보세요! Google로 로그인하고 인생을 마치면 이 자리에 오릅니다.') +
        '</div>';
    } else {
      html = (data.entries || []).map(function (r) {
        var rank = r.rank || 0;
        var medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank);
        var big = lgSort === 'assets' ? Life.formatAsset(r.net_assets) : scoreText(r.score);
        var small = lgSort === 'assets' ? scoreText(r.score) + '점' : Life.formatAsset(r.net_assets);
        var meta = [esc(r.grade || '-')];
        if (r.archetype) meta.push(esc(r.archetype));
        var scn = scenarioShort(r.scenario);
        if (scn) meta.push(esc(scn));
        if (r.display_name && r.display_name !== '익명 플레이어' && r.display_name !== r.character_name) {
          meta.push('플레이어 ' + esc(r.display_name));
        }
        return '<div class="lg-row' + (r.mine ? ' mine' : '') + (rank > 0 && rank <= 3 ? ' top' : '') + '">' +
          '<div class="lg-rank">' + medal + '</div>' +
          '<div class="lg-main">' +
            '<div class="lg-line1"><b>' + esc(r.character_name) + '</b>' +
              '<span class="lg-gen">' + (r.generation > 1 ? r.generation + '대' : '1대') + '</span>' +
              '<span class="lg-age">' + Math.round(r.final_age || 0) + '세</span>' +
              (r.mine ? '<span class="lg-mine">내 기록</span>' : '') + '</div>' +
            (r.title ? '<div class="lg-title">' + esc(r.title) + '</div>' : '') +
            '<div class="lg-meta">' + meta.join(' · ') + '</div>' +
          '</div>' +
          '<div class="lg-score"><b>' + big + '</b><span>' + small + '</span></div>' +
          '</div>';
      }).join('') +
        '<p class="hall-fine">전체 랭킹은 로그인한 플레이어가 등록한 기록입니다.<br>' +
        '이메일은 공개되지 않고, 캐릭터 이름·점수·자산만 보입니다.</p>';
    }
    $('lgBody').innerHTML = html;
    $('lgBody').scrollTop = 0;
  }

  function saveNick() {
    var LB = window.Leaderboard;
    if (!LB) return;
    var v = LB.setNick($('lgNick').value);
    $('lgNick').value = v;
    toast('랭킹 이름을 「' + v + '」로 저장했습니다 · 다음에 올리는 기록부터 적용');
    renderHallGlobal();
  }

  function bindHall() {
    $('hallBack').addEventListener('click', closeHall);
    $('hallTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('.hall-tab');
      if (!btn) return;
      hallTab = btn.dataset.tab;
      renderHall();
    });

    // 내 전당 | 🏆 전체 랭킹
    $('hallViews').addEventListener('click', function (e) {
      var btn = e.target.closest('.hall-view');
      if (!btn) return;
      setHallView(btn.dataset.view);
    });

    // 총점 순 | 자산 순
    $('lgSorts').addEventListener('click', function (e) {
      var btn = e.target.closest('.lg-sort');
      if (!btn) return;
      var next = btn.dataset.sort === 'assets' ? 'assets' : 'score';
      if (next === lgSort && lgData) return;
      lgSort = next;
      lgData = null;
      renderHall();
      loadGlobal();
    });

    $('lgNickSave').addEventListener('click', saveNick);
    $('lgClear').addEventListener('click', function () {
      var LB = window.Leaderboard;
      if (!LB) return;
      if (!window.confirm('전체 랭킹에 올린 내 기록을 모두 지울까요?')) return;
      LB.clearMine().then(function (res) {
        toast((res && res.removed ? res.removed + '건' : '내 기록을') + ' 전체 랭킹에서 지웠습니다');
        lgData = null;
        loadGlobal();
      }).catch(function (e) {
        toast('지우지 못했습니다 · ' + ((e && e.message) || '잠시 뒤 다시'));
      });
    });
    $('lgUpload').addEventListener('click', function () {
      var LB = window.Leaderboard;
      if (!LB) return;
      var btn = $('lgUpload');
      btn.disabled = true;
      LB.submitBest(3).then(function (res) {
        btn.disabled = false;
        if (!res || !res.results || !res.results.length) toast('올릴 기록이 없습니다');
        lgData = null;
        loadGlobal();
      }).catch(function (e) {
        btn.disabled = false;
        toast('올리지 못했습니다 · ' + ((e && e.message) || '잠시 뒤 다시'));
      });
    });
    $('lgNick').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); saveNick(); }
    });
    $('lgAuto').addEventListener('change', function () {
      if (!window.Leaderboard) return;
      var on = window.Leaderboard.setAuto($('lgAuto').checked);
      toast(on ? '🏆 새 기록을 자동으로 올립니다' : '🏆 자동 등록을 껐습니다');
    });
  }

  /* ── 엔딩 / 인생 요약 ──
     isFinal=true  → 80세·건강 종료의 진짜 엔딩
     isFinal=false → 플레이 중 '요약' (인생은 계속된다 — 등급·결과 카드를 내지 않는다) */
  var lastEndingFinal = true;

  /* 🎯 이번 생의 목표 결과 — 엔딩·인생 요약 맨 위에 배지로 붙는다 */
  function endGoalHtml(g, finalAge) {
    if (!g) return '';
    if (g.free) {
      return '<div class="end-goal free">' +
        '<span class="eg-emoji" aria-hidden="true">🕊️</span>' +
        '<div class="eg-body"><b>목표 없이 산 인생</b><span>' + esc(g.grade) + '등급 · ' + esc(g.gradeLabel) + '</span></div>' +
        '</div>';
    }
    var curText = Life.goalAmountText(g.key, g.cur);
    var tgtText = Life.goalAmountText(g.key, g.target);
    var leftText = Life.goalAmountText(g.key, g.left);
    var line = finalAge + '세 ' + curText +
      (g.achieved ? ' · 목표 ' + tgtText + '을 넘었습니다'
        : (g.left > 0 && g.left < 1 ? ' · 목표 ' + tgtText + '에 발끝이 닿았습니다'
          : ' · 목표 ' + tgtText + '까지 ' + leftText + ' 모자랐습니다'));
    return '<div class="end-goal ' + (g.achieved ? 'hit' : 'miss') + '">' +
      '<span class="eg-emoji" aria-hidden="true">🎯</span>' +
      '<div class="eg-body"><b>' + (g.achieved ? '목표 달성 · ' : '목표 미달 · ') + esc(g.aim) + '</b>' +
      '<span>' + esc(line) + '</span></div>' +
      (g.achieved ? '<span class="eg-badge">달성</span>' : '<span class="eg-badge">' + Math.round(g.pct) + '%</span>') +
      '</div>';
  }

  function renderEnding(isFinal) {
    if (!state) return;
    if (state.grad && state.grad.registered) { renderGradEnding(); return; }
    var sum = Life.summary(state);
    var healthEnd = state.endingKind === 'health';
    var gradeClass = sum.grade.toLowerCase();
    var finalAge = Math.min(state.age, Life.END_AGE);
    lastEndingFinal = !!isFinal;
    if ($('endHead')) $('endHead').hidden = !!isFinal;

    var highlights = sum.highlights.map(function (hl) {
      return '<div class="highlight">' +
        '<div class="h-when">' + Life.ageMonthLabel(hl.age, hl.month) + ' · ' + esc(hl.place || '') + '</div>' +
        '<div class="h-title">' + esc(hl.title) + '</div>' +
        '<div class="h-text">' + esc(hl.result) + '</div>' +
        '</div>';
    }).join('');

    var tags = sum.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');

    var lifeRank = Life.hallRank(healthEnd ? 'life_health' : 'life80', Life.scoreOfStats(state.stats));

    var html =
      (isFinal
        ? '<div class="grade-row">' +
            '<div class="grade ' + gradeClass + '">' + sum.grade + '</div>' +
            '<div><div class="g-meta">' + esc(sum.gradeLabel) + ' · 총점 ' + sum.score + '</div>' +
            '<div class="g-meta">인생을 마쳤습니다</div></div>' +
          '</div>'
        : '<div class="sum-live"><span class="sum-live-chip">진행 중</span>' +
            '<span>' + Life.ageMonthLabel(state.age, state.month) + ' · 선택 ' + sum.turns + '개</span></div>') +
      (isFinal ? endGoalHtml(sum.goal, finalAge) : '') +
      '<div class="ending-card">' +
        (window.LifeAvatar ? '<div class="end-avatar">' + window.LifeAvatar.svg(state) +
          '<span>' + (state.gender === '여' ? '여성' : '남성') + ' · ' + finalAge + '세의 모습</span></div>' : '') +
        '<div class="end-kicker">' + (healthEnd ? '몸이 먼저 인생을 접었습니다' : (isFinal ? '당신의 인생은' : '지금까지의 인생은')) + '</div>' +
        (healthEnd ? '<div class="end-health" style="margin:10px 0;padding:9px 10px;border-radius:12px;background:#fdecec;color:#a12b25;font-weight:700;text-align:center;line-height:1.45">💔 건강 악화로 ' + sum.finalAge + '세에 인생이 끝났습니다</div>' : '') +
        (isFinal && sum.archetype ? '<div class="end-arch">' + sum.archetype.emoji + ' ' + esc(sum.archetype.label) + '</div>' : '') +
        '<h2 class="end-title">' + esc(sum.title) + '</h2>' +
        '<p class="end-summary">' + esc(sum.oneLiner) + '</p>' +
        '<div class="end-stats">' +
          '<div class="end-stat"><div class="es-label">' + (isFinal ? '마지막 나이' : '현재 나이') + '</div><div class="es-val">' + finalAge + '세</div></div>' +
          '<div class="end-stat"><div class="es-label">남은 재산</div><div class="es-val">' + esc(Life.formatAsset(sum.stats.asset)) + '</div></div>' +
          '<div class="end-stat"><div class="es-label">체력 / 멘탈</div><div class="es-val">' + Math.round(sum.stats.hp) + ' / ' + Math.round(sum.stats.mental) + '</div></div>' +
          '<div class="end-stat"><div class="es-label">매력 / 호감도</div><div class="es-val">' + Math.round(sum.stats.charm) + ' / ' + Math.round(sum.stats.social) + '</div></div>' +
          '<div class="end-stat wide"><div class="es-label">역량 / 행운</div><div class="es-val">' + Math.round(sum.stats.intel) + ' / ' + Math.round(sum.stats.luck) + '</div></div>' +
          '<div class="end-stat wide"><div class="es-label">쌓인 선택</div><div class="es-val">' + sum.turns + '개</div></div>' +
        '</div>' +
        '<div class="end-brand">🎲 인생 한 턴</div>' +
      '</div>' +
      cameoEndHtml(sum.cameo) +
      (isFinal ? recallCard(Life.recall(state, healthEnd ? 'health' : 'life'),
        healthEnd ? '몸이 남긴 마지막 기록' : '여든 살의 나에게',
        healthEnd ? (sum.finalAge + '세 · 인생 회고') : '80세 · 인생 회고') : '') +
      (highlights ? '<div class="end-section-title">인생 하이라이트</div><div class="highlights">' + highlights + '</div>' : '') +
      (tags ? '<div class="end-section-title">남은 것들</div><div class="tag-cloud">' + tags + '</div>' : '') +
      (isFinal && lifeRank.count
        ? '<div class="end-hall">🏆 명예의 전당 · ' + (healthEnd ? '건강 조기 엔딩' : '80세 완주') +
          ' <b>' + lifeRank.count + '명 중 ' + lifeRank.rank + '위</b></div>'
        : '') +
      '<div class="end-actions">' +
        (isFinal
          ? '<button class="btn primary" id="endRestart">새 인생 시작하기</button>'
          : '<button class="btn primary" id="endContinue">계속 살기 →</button>') +
        '<button class="btn log" id="endLog">📖 일지</button>' +
      '</div>' +
      '<div class="end-actions second">' +
        '<button class="btn log" id="endHall">🏆 명예의 전당</button>' +
        (isFinal
          ? '<button class="btn log share-card" id="endShare" aria-label="결과 카드 저장 또는 공유">' +
              '<b>📸 결과 카드</b><span>저장 · 공유</span></button>'
          : '') +
      '</div>';

    $('endingScroll').innerHTML = html;
    showScreen('ending');
    if (isFinal) checkTitles();   // 마지막 나이에 만난 직업・인연도 도감에 남긴다
    if (isFinal && window.Sfx) window.Sfx.ending();

    var cont = $('endContinue');
    if (cont) cont.addEventListener('click', function () { showScreen('play'); renderGame(); });
    var restart = $('endRestart');
    if (restart) restart.addEventListener('click', resetGame);
    $('endLog').addEventListener('click', function () {
      if (!state.history.length) return;
      openSheet();
    });
    var hb = $('endHall');
    if (hb) hb.addEventListener('click', function () { openHall('ending'); });
    var sh = $('endShare');
    if (sh) sh.addEventListener('click', openShareCard);
  }

  /* ═════════════ 📸 엔딩 결과 카드 ═════════════
     1080×1350 카드를 canvas 로 그리고, 미리보기에서 저장(PNG) 또는 공유(모바일 공유 시트). */
  function openShareCard() {
    if (!state) return;
    if (!window.ShareCard) { toast('결과 카드를 만들 수 없습니다'); return; }
    var canvas = window.ShareCard.render(state);
    if (!canvas) { toast('이 브라우저에서는 카드를 만들 수 없습니다'); return; }
    try {
      $('smImg').src = canvas.toDataURL('image/png');
    } catch (e) { toast('카드를 그리지 못했습니다'); return; }
    $('smSub').textContent = '1080×1350 · PNG · ' + window.ShareCard.filename(state);
    var canShare = window.ShareCard.canShareFiles();
    $('smShare').hidden = !canShare;
    /* 앱(WebView)처럼 저장·공유가 막히는 곳에서도 방법이 있게 — 길게 눌러 사진에 저장 */
    if ($('smNote')) {
      $('smNote').textContent = canShare
        ? '카카오톡·인스타로 보내거나, 길게 눌러 저장하세요'
        : '이미지를 길게 눌러 사진 앨범에 저장할 수도 있어요';
    }
    $('shareModal').hidden = false;
    $('shareModal').setAttribute('aria-hidden', 'false');
    /* 카드도 앱과 같은 Gmarket Sans 로 — 첫 진입에서 웹폰트가 아직 도착 전이면
       도착한 뒤 한 번 더 그린다(안 그러면 시스템 글꼴로 그린 카드가 남는다). */
    if (document.fonts && document.fonts.load) {
      var life = state;
      Promise.all([
        document.fonts.load('600 28px "Gmarket Sans"'),
        document.fonts.load('700 28px "Gmarket Sans"')
      ]).then(function () {
        if ($('shareModal').hidden) return;
        var again = window.ShareCard.render(life);
        if (!again) return;
        try { $('smImg').src = again.toDataURL('image/png'); } catch (e) {}
      }).catch(function () {});
    }
  }

  function closeShareCard() {
    $('shareModal').hidden = true;
    $('shareModal').setAttribute('aria-hidden', 'true');
    $('smImg').removeAttribute('src');
  }

  function renderGradEnding() {
    var info = Life.gradInfo(state);
    if (!info) { renderEnding(false); return; }
    if ($('endHead')) $('endHead').hidden = true;
    var def = info.def;
    var recall = Life.recall(state, 'grad');
    var sum = Life.summary(state);
    var hall = info.hall || { count: 0, rank: 1, best: null };

    var highlights = sum.highlights.map(function (hl) {
      return '<div class="highlight">' +
        '<div class="h-when">' + Life.ageMonthLabel(hl.age, hl.month) + ' · ' + esc(hl.place || '') + '</div>' +
        '<div class="h-title">' + esc(hl.title) + '</div>' +
        '<div class="h-text">' + esc(hl.result) + '</div></div>';
    }).join('');
    var tags = sum.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');

    var html =
      '<div class="grade-row">' +
        '<div class="grade ' + info.grade.toLowerCase() + '">' + info.grade + '</div>' +
        '<div><div class="g-meta">' + esc(info.gradeLabel) + ' · 종합 ' + Math.round(info.score) + '점</div>' +
        '<div class="g-meta">' + esc(def.short) + ' · 명예의 전당 등록 완료</div></div>' +
      '</div>' +
      '<div class="ending-card grad-ending">' +
        '<div class="end-kicker">' + def.emoji + ' ' + esc(def.label) + '</div>' +
        '<h2 class="end-title">' + esc(info.title) + '</h2>' +
        '<p class="end-summary">' + esc(sum.oneLiner) + '</p>' +
        '<div class="end-stats">' +
          '<div class="end-stat"><div class="es-label">졸업 나이</div><div class="es-val">' + info.age + '세</div></div>' +
          '<div class="end-stat"><div class="es-label">남은 재산</div><div class="es-val">' + esc(Life.formatAsset(info.stats.asset)) + '</div></div>' +
          '<div class="end-stat"><div class="es-label">체력 / 멘탈</div><div class="es-val">' + Math.round(info.stats.hp) + ' / ' + Math.round(info.stats.mental) + '</div></div>' +
          '<div class="end-stat"><div class="es-label">매력 / 호감도</div><div class="es-val">' + Math.round(info.stats.charm) + ' / ' + Math.round(info.stats.social) + '</div></div>' +
          '<div class="end-stat wide"><div class="es-label">역량 / 행운</div><div class="es-val">' + Math.round(info.stats.intel) + ' / ' + Math.round(info.stats.luck) + '</div></div>' +
          '<div class="end-stat wide"><div class="es-label">명예의 전당 순위</div><div class="es-val">' +
            hall.count + '명 중 ' + hall.rank + '위 · 상위 ' + (info.total.top || 50) + '%</div></div>' +
        '</div>' +
        '<div class="end-brand">🎲 인생 한 턴</div>' +
      '</div>' +
      cameoEndHtml(sum.cameo) +
      recallCard(recall, '그 시절의 나에게', info.age + '세 · ' + def.short) +
      (highlights ? '<div class="end-section-title">인생 하이라이트</div><div class="highlights">' + highlights + '</div>' : '') +
      (tags ? '<div class="end-section-title">남은 것들</div><div class="tag-cloud">' + tags + '</div>' : '') +
      '<div class="end-actions">' +
        '<button class="btn primary" id="endRestart">새 인생 시작하기</button>' +
        '<button class="btn log" id="endLog">📖 일지</button>' +
      '</div>' +
      '<div class="end-actions second">' +
        '<button class="btn log" id="endHall">🏆 명예의 전당</button>' +
        '<button class="btn log share-card" id="endShare" aria-label="결과 카드 저장 또는 공유">' +
          '<b>📸 결과 카드</b><span>저장 · 공유</span></button>' +
      '</div>';

    $('endingScroll').innerHTML = html;
    showScreen('ending');
    if (window.Sfx) window.Sfx.ending();
    $('endRestart').addEventListener('click', resetGame);
    $('endLog').addEventListener('click', function () {
      if (!state.history.length) return;
      openSheet();
    });
    $('endHall').addEventListener('click', function () { openHall('ending'); });
    $('endShare').addEventListener('click', openShareCard);
  }

  /* ═════════════ 📔 인생 도감 — 칭호 · 직업 · 인연 ═════════════
     2026-11-28: 칭호 도감 하나였던 것을 탭 세 개로 넓혔다.
       🏅 칭호  : titles.js  (유년·학창기 숨은 칭호 20종)
       💼 직업  : codex.js   (그 인생이 걸어간 길 22종)
       💕 인연  : codex.js   (첫사랑·배우자·자녀·이전 회차 인물 13종)
     기존 id(titleModal·tmBody·tmSub·tmBar)는 그대로 두어 예전 검사·바로가기가 계속 된다. */
  var badgeTimer = null;
  var codexTab = 'title';
  var CODEX_TABS = [
    { id: 'title', emoji: '🏅', label: '칭호' },
    { id: 'job',   emoji: '💼', label: '직업' },
    { id: 'bond',  emoji: '💕', label: '인연' }
  ];

  function checkTitles() {
    if (!state) return;
    var got = [];
    if (window.TitleBook) {
      window.TitleBook.check(state).forEach(function (t) {
        got.push({ emoji: t.emoji, name: t.name, desc: t.desc, kicker: '🏅 새 칭호', tab: 'title' });
      });
    }
    if (window.CareerBook) {
      window.CareerBook.check(state).forEach(function (t) {
        got.push({
          emoji: t.emoji, name: t.name, desc: t.desc,
          kicker: t.kind === 'job' ? '💼 새 직업' : '💕 새 인연',
          tab: t.kind === 'job' ? 'job' : 'bond'
        });
      });
    }
    if (got.length) {
      if (window.Sfx) window.Sfx.title();
      showTitleBadge(got);
    }
  }

  function showTitleBadge(titles) {
    var old = $('badgePop');
    if (old) old.remove();
    var t = titles[0];
    if (!t) return;
    var extra = titles.length > 1 ? ' · 외 ' + (titles.length - 1) + '개' : '';
    var pop = document.createElement('div');
    pop.className = 'badge-pop';
    pop.id = 'badgePop';
    pop.setAttribute('role', 'status');
    pop.innerHTML =
      '<div class="bp-emoji">' + t.emoji + '</div>' +
      '<div class="bp-body">' +
        '<div class="bp-kicker">' + esc(t.kicker || '🏅 새 칭호') + esc(extra) + '</div>' +
        '<div class="bp-name">' + esc(t.name) + '</div>' +
        '<div class="bp-desc">' + esc(t.desc) + '</div>' +
      '</div>' +
      '<button type="button" class="bp-open" id="badgeOpen">도감 →</button>';
    // 카드 전체는 누르지 않는다 — 지나가다 잘못 눌러 화면이 바뀌지 않게.
    // '도감 →' 버튼만 도감을 연다.
    pop.querySelector('.bp-open').addEventListener('click', function (e) {
      e.stopPropagation();
      clearTimeout(badgeTimer);
      pop.remove();
      openTitleBook(t.tab || 'title');
    });
    $('app').appendChild(pop);
    requestAnimationFrame(function () { pop.classList.add('show'); });
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(function () {
      pop.classList.remove('show');
      setTimeout(function () { if (pop.parentNode) pop.remove(); }, 320);
    }, 2500);
  }

  function ensureTitleModal() {
    var modal = $('titleModal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'title-modal';
    modal.id = 'titleModal';
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML =
      '<header class="tm-top">' +
        '<button type="button" class="tm-close" id="tmClose" aria-label="닫기">✕</button>' +
        '<div class="tm-title-box">' +
          '<h2>📔 인생 도감</h2>' +
          '<p id="tmSub">—</p>' +
        '</div>' +
      '</header>' +
      '<div class="tm-tabs" id="tmTabs" role="tablist" aria-label="도감 종류"></div>' +
      '<div class="tm-progress"><i id="tmBar"></i></div>' +
      '<div class="tm-body" id="tmBody"></div>' +
      '<p class="tm-note" id="tmNote">해금한 도감은 이 브라우저에 남습니다 · 새 인생을 시작해도 그대로예요</p>';
    $('app').appendChild(modal);
    $('tmClose').addEventListener('click', closeTitleBook);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeTitleBook(); });
    $('tmTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('.tm-tab');
      if (!btn) return;
      codexTab = btn.dataset.tab || 'title';
      renderCodex();
      if (window.Sfx) window.Sfx.pick();
    });
    return modal;
  }

  /* 탭별 진행도 */
  function codexProgress() {
    var out = { title: { got: 0, total: 0, pct: 0 }, job: { got: 0, total: 0, pct: 0 }, bond: { got: 0, total: 0, pct: 0 } };
    if (window.TitleBook) out.title = window.TitleBook.progress();
    if (window.CareerBook) {
      out.job = window.CareerBook.progress('job');
      out.bond = window.CareerBook.progress('bond');
    }
    var got = out.title.got + out.job.got + out.bond.got;
    var total = out.title.total + out.job.total + out.bond.total;
    return { tabs: out, got: got, total: total, pct: total ? Math.round((got / total) * 100) : 0 };
  }

  function itemHtml(rec, t, lockedDesc, kindLabel) {
    var when = rec ? (Life.ageMonthLabel(rec.age, rec.month || 1) + (rec.name ? ' · ' + rec.name : '')) :
      (t.ages && t.ages[0] === t.ages[1] ? t.ages[0] + '세에 해금' : (t.ages ? t.ages[0] + '~' + t.ages[1] + '세에 해금' : lockedDesc));
    return '<div class="tb-item' + (rec ? ' got' : '') + '">' +
      '<div class="tb-emoji">' + (rec ? t.emoji : '🔒') + '</div>' +
      '<div class="tb-body">' +
        '<div class="tb-name">' + (rec ? esc(t.name) : '???') +
          '<span class="tb-kind">' + esc(kindLabel || t.kind || '') + '</span></div>' +
        '<div class="tb-desc">' + (rec ? esc(t.desc) : esc(lockedDesc)) + '</div>' +
        '<div class="tb-when">' + esc(when) + '</div>' +
      '</div>' +
    '</div>';
  }

  function renderCodex() {
    var prog = codexProgress();
    var tab = codexTab;
    var tabs = CODEX_TABS.map(function (t) {
      var on = t.id === tab;
      var p = prog.tabs[t.id] || { got: 0, total: 0 };
      return '<button type="button" class="tm-tab' + (on ? ' active' : '') + '" data-tab="' + t.id + '"' +
        ' role="tab" aria-selected="' + (on ? 'true' : 'false') + '">' + t.emoji + ' ' + esc(t.label) +
        '<span class="tm-tab-n">' + p.got + '/' + p.total + '</span></button>';
    }).join('');
    $('tmTabs').innerHTML = tabs;
    var p = prog.tabs[tab] || prog;
    $('tmSub').textContent = p.got + ' / ' + p.total + ' 수집 · ' + p.pct + '%';
    $('tmBar').style.width = Math.max(2, p.pct) + '%';

    var html = '';
    if (tab === 'title' && window.TitleBook) {
      var owned = window.TitleBook.owned();
      html = window.TitleBook.LIST.map(function (t) {
        return itemHtml(owned[t.id], t, '아직 만나지 못한 칭호입니다', t.kind);
      }).join('');
      $('tmNote').hidden = false;
      $('tmNote').textContent = '해금한 칭호는 이 브라우저에 남습니다 · 새 인생을 시작해도 그대로예요';
    } else if (window.CareerBook) {
      var group = tab === 'job' ? window.CareerBook.JOB : window.CareerBook.BOND;
      var maps = window.CareerBook.owned();
      html = group.map(function (t) {
        return itemHtml(maps[t.id], t, tab === 'job' ? '아직 걸어보지 않은 길입니다' : '아직 만나지 못한 인연입니다',
          tab === 'job' ? '직업' : '인연');
      }).join('');
      $('tmNote').hidden = false;
      $('tmNote').textContent = tab === 'job'
        ? '그 인생에서 실제로 걸어간 길만 쌓입니다 · 진학·첫 직장·창업·부업까지'
        : '스쳐 간 인연도 남습니다 · 이전 회차 인물과의 인연은 🧬로 표시됩니다';
    }
    $('tmBody').innerHTML = html || '<div class="hall-empty">도감을 불러오지 못했습니다</div>';
    $('tmBody').scrollTop = 0;
  }

  function openTitleBook(tab) {
    if (!window.TitleBook && !window.CareerBook) return;
    if (tab) codexTab = tab;
    var modal = ensureTitleModal();
    renderCodex();
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeTitleBook() {
    var modal = $('titleModal');
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
  }

  /* ── 토스트 ── */
  var toastTimer = null;
  function toast(msg) {
    var node = $('toast');
    node.textContent = msg;
    node.hidden = false;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      node.classList.remove('show');
      setTimeout(function () { node.hidden = true; }, 260);
    }, 1900);
  }

  /* ── 새로 시작 ── */
  function resetGame() {
    autoClear();
    if (state && state.history.length && !state.ended) {
      if (!window.confirm('지금 인생을 지우고 처음부터 시작할까요?')) return;
    }
    Life.clear();
    state = null;
    closeSheet();
    showScreen('start');
    renderStart();
    window.scrollTo(0, 0);
    $('screen-start').scrollTop = 0;
  }

  function closeMoreMenu() {
    var menu = $('moreMenu'), btn = $('moreBtn');
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function bindMoreMenu() {
    var btn = $('moreBtn'), menu = $('moreMenu');
    if (!btn || !menu) return;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = menu.hidden;
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.addEventListener('click', function (e) {
      if (menu.hidden) return;
      if (e.target === btn || menu.contains(e.target)) return;
      closeMoreMenu();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMoreMenu();
    });
  }

  /* ── 바인딩 ── */
  function bind() {
    $('advanceBtn').addEventListener('click', advance);
    $('logBtn').addEventListener('click', openSheet);
    $('sheetClose').addEventListener('click', closeSheet);
    $('overlay').addEventListener('click', closeSheet);
    $('summaryBtn').addEventListener('click', function () {
      if (!state) return;
      autoClear();
      renderEnding(false);
    });
    if ($('endClose')) $('endClose').addEventListener('click', function () {
      showScreen('play');
      renderGame();
    });
    $('resetBtn').addEventListener('click', function () {
      closeMoreMenu();
      resetGame();
    });
    $('hallBtnPlay').addEventListener('click', function () {
      closeMoreMenu();
      openHall('play');
    });
    bindMoreMenu();
    var fbPlay = $('fbBtnPlay');
    if (fbPlay) fbPlay.addEventListener('click', openFeedback);

    // 🎯 이번 생 목표 HUD · 중간 점검 카드
    var goalHud = $('goalHud');
    if (goalHud) goalHud.addEventListener('click', function () {
      if (!state) return;
      autoClear();
      openCheckpoint(0);
    });
    if ($('cpClose')) $('cpClose').addEventListener('click', closeCheckpoint);
    if ($('cpGo')) $('cpGo').addEventListener('click', closeCheckpoint);
    if ($('cpModal')) $('cpModal').addEventListener('click', function (e) {
      if (e.target === $('cpModal')) closeCheckpoint();
    });

    ['rewardUndo', 'rewardReroll', 'rewardHeal'].forEach(function (id) {
      var btn = $(id);
      if (!btn) return;
      btn.addEventListener('click', function () { requestReward(btn.dataset.reason); });
    });
    initAdZone();
    bindAcct();
    bindHall();
    initSfx();

    // 📸 결과 카드 미리보기 · 저장 · 공유
    $('smClose').addEventListener('click', closeShareCard);
    $('shareModal').addEventListener('click', function (e) {
      if (e.target === $('shareModal')) closeShareCard();
    });
    $('smSave').addEventListener('click', function () {
      if (!state || !window.ShareCard) return;
      window.ShareCard.download(state).then(function (r) {
        toast(r && r.ok ? '📸 결과 카드를 저장했습니다' : '저장하지 못했습니다');
      });
    });
    $('smShare').addEventListener('click', function () {
      if (!state || !window.ShareCard) return;
      window.ShareCard.share(state).then(function (r) {
        if (!r) return;
        if (r.mode === 'share') toast('공유 시트를 열었습니다');
        else if (r.mode === 'cancel') return;
        else if (r.ok) toast('📸 이미지로 저장했습니다');
        else toast('공유하지 못했습니다');
      });
    });

    // 칭호 도감 진입 (시작 화면 · 플레이 화면)
    var tbStart = $('titleBtnStart');
    if (tbStart) tbStart.addEventListener('click', function () { openTitleBook('title'); });
    var tbHall = $('hallTitles');
    if (tbHall) tbHall.addEventListener('click', function () { openTitleBook('title'); });

    // ☁️ 구글 로그인 · 동기화 칩 (시작 화면 · 명예의 전당)
    if (window.CloudSync) {
      window.CloudSync.mount($('syncRow'));
      window.CloudSync.mount($('hallSyncRow'));
    }

    // 결과 카드 안의 ⏸ 일시정지 토글 (카드가 다시 그려져도 살아 있게 위임)
    $('stageInner').addEventListener('click', function (e) {
      if (e.target.closest('#autoPause')) { e.preventDefault(); autoToggle(); }
    });

    // 탭을 떠나면 타이머를 멈춘다 (돌아왔을 때 모르는 사이 넘어가 있지 않게)
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && auto.running) {
        auto.remain = Math.max(1, auto.deadline - Date.now());
        autoClear();
        if ($('autoRow')) autoPausedState();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeTitleBook();
        closeShareCard();
        closeLegacyModal();
        closeCheckpoint();
      }
    });
  }

  /* ── 🔊 효과음 토글 (상단 바) ──
     기본은 켜짐. 누를 때마다 켜고 끄며, 상태는 localStorage 에 남는다.
     iOS 사파리는 사용자 제스처 전에 소리를 막으므로, 처음 화면을 건드리는 순간 연다. */
  function initSfx() {
    var btn = $('sfxBtn');
    if (!window.Sfx) { if (btn) btn.hidden = true; return; }
    if (!window.Sfx.supported()) { if (btn) btn.hidden = true; return; }
    paintSfx();
    if (btn) {
      btn.addEventListener('click', function () {
        window.Sfx.unlock();
        var muted = window.Sfx.toggle();
        paintSfx();
        toast(muted ? '🔇 효과음을 꼈습니다' : '🔊 효과음을 켰습니다');
      });
    }
    var once = function () {
      window.Sfx.unlock();
      document.removeEventListener('pointerdown', once);
      document.removeEventListener('keydown', once);
    };
    document.addEventListener('pointerdown', once, { passive: true });
    document.addEventListener('keydown', once);
  }

  function paintSfx() {
    var btn = $('sfxBtn');
    if (!btn || !window.Sfx) return;
    var muted = window.Sfx.isMuted();
    btn.textContent = muted ? '🔇' : '🔊';
    btn.classList.toggle('off', muted);
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btn.setAttribute('aria-label', muted ? '효과음 켜기' : '효과음 끄기');
  }

  window.addEventListener('DOMContentLoaded', function () {
    renderStart();
    syncGenderChips();
    bindStart();
    bind();

    // 🗑️ 계정 삭제를 마치고 새로 열린 화면에서 한 번만 안내한다
    try {
      var flash = localStorage.getItem(FLASH_KEY);
      if (flash) {
        localStorage.removeItem(FLASH_KEY);
        setTimeout(function () { toast(flash); }, 350);
      }
    } catch (e) {}

    // ☁️ 동기화가 화면을 다시 그릴 수 있게 앱 상태를 열어 둔다
    //   (플레이 중에는 이 기기의 인생을 지키는 판단에 쓰인다)
    window.LifeApp = {
      isPlaying: function () { return !!state && screenName === 'play'; },
      screen: function () { return screenName; },
      /* 보상형 광고가 실패·중단됐을 때 ads.js 가 부른다 — 게임 상태는 그대로 둔다 */
      adNotice: function (msg) { toast(msg); }
    };
    window.addEventListener('life-sim-sync-applied', function () {
      if (screenName === 'start') renderStart();
      else if (screenName === 'hall') renderHall();
      if (window.CloudSync) window.CloudSync.renderAll();
    });
    window.addEventListener('life-sim-sync-signed-in', function () {
      renderStart();
      toast('☁️ Google 계정과 연결했습니다');
    });
    window.addEventListener('life-sim-sync', function () { updateAcctRow(); });
    if (window.CloudSync) window.CloudSync.start();

    // 🏆 전체 랭킹 — 엔딩에서 기록이 생기면(로그인 + 자동 등록 켜짐) 서버로 올린다
    if (window.Leaderboard) window.Leaderboard.start();
    window.addEventListener('life-sim-leaderboard-submitted', function (e) {
      var d = e.detail || {};
      toast('🏆 전체 랭킹에 올렸습니다' + (d.rank ? ' · ' + d.rank + '위' : ''));
      if (hallView === 'global' && screenName === 'hall') { lgData = null; loadGlobal(); }
    });
    window.addEventListener('life-sim-leaderboard-failed', function (e) {
      if (lgToastOnce) return;
      lgToastOnce = true;
      var d = e.detail || {};
      toast('전체 랭킹 등록 실패 · ' + (d.error || '잠시 뒤 다시 시도해 주세요'));
    });

    // 저장된 게임이 있으면 바로 이어서 열지 않고 시작 화면에서 선택하게 둔다.
  });
})();
