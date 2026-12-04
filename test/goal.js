// 🎯 이번 생의 목표 · 중간 점검 검사 (2026-12-04)
//   node test/goal.js
//   · 목표 다섯 + 자유/랜덤이 실제 능력치·인생 점수와 맞물리는가
//   · 새 게임의 출발 값이 시나리오·유산까지 반영한 '지금 값'으로 박히는가
//   · 진행률은 출발 0% → 목표 100%, 넘어도 100%에서 멈추는가
//   · 페이스(있어야 할 진행률)와 그 말이 20·40·60세에서 앞섬/뒤짐을 제대로 가르는가
//   · 20·40·60세 중간 점검이 '막 넘은' 진행에서만 한 번 뜨는가(빠른 모드 점프 포함)
//   · 80세 판정(달성·미달·자유)과 요약(summary.goal)이 같은 값을 쓰는가
//   · 목표가 게임 수치를 바꾸지 않는가(밸런스 무변경)
//   · 목표가 없던 예전 저장본이 '자유'로 이어지는가
const path = require('path');
const { load } = require('../tools/lib-load');

const base = path.join(__dirname, '..', 'assets');
const { Life } = load(base);

const results = [];
const check = (name, cond, extra) => results.push(`${cond ? 'PASS' : 'FAIL'} · ${name}${extra ? ' — ' + extra : ''}`);
const KEYS = new Set(['hp', 'mental', 'charm', 'social', 'intel', 'luck', 'asset']);
const GOALS = Life.GOALS;

/* ═════════ ① 목표 정의 ═════════ */
check('목표는 5개', GOALS.length === 5, GOALS.map((g) => g.id).join(','));
check('목표 id 가 서로 다름', new Set(GOALS.map((g) => g.id)).size === GOALS.length);
check('모든 목표에 이름·별명·한 줄·목표값', GOALS.every((g) => g.emoji && g.name && g.title && g.aim && g.how && typeof g.target === 'number'));
check('목표 능력치는 실제 스탯이거나 인생 점수', GOALS.every((g) => g.key === 'score' || KEYS.has(g.key)), GOALS.map((g) => g.key).join(','));
check('능력치 목표값은 0~100', GOALS.filter((g) => g.key !== 'asset' && g.key !== 'score').every((g) => g.target > 0 && g.target <= 100),
  GOALS.filter((g) => g.key !== 'asset' && g.key !== 'score').map((g) => g.aim).join(' · '));
check('재산 목표는 만원 단위 양수', GOALS.filter((g) => g.key === 'asset').every((g) => g.target >= 1000));
check('인생 점수 목표는 엔딩 A등급 문턱(71)', Life.goalById('honor').target === 71 && Life.scoreGrade(71).grade === 'A');
check('자유 목표는 목표값이 없음', Life.GOAL_FREE.key === null && Life.GOAL_FREE.target === null);
check('중간 점검 나이는 20·40·60', JSON.stringify(Life.GOAL_CHECKPOINTS) === '[20,40,60]');

/* ═════════ ② 새 게임의 출발 값 ═════════ */
Life.START_AGES.forEach(({ age }) => {
  GOALS.filter((g) => g.key && g.key !== 'score').forEach((g) => {
    const s = Life.newGame({ name: '출발', gender: '남', startAge: age, goal: g.id });
    const p = Life.goalProgress(s);
    check(`${age}세 ${g.name} 출발 값이 지금 값`, Math.abs(s.goal.base - Math.round(s.stats[g.key] * 10) / 10) < 0.05,
      `base ${s.goal.base} · stats ${s.stats[g.key]}`);
    check(`${age}세 ${g.name} 출발 진행률 0%`, p.pct === 0 && p.done === false, p.pct + '%');
  });
});
const honor = Life.newGame({ name: '점수', gender: '여', startAge: 25, goal: 'honor' });
check('인생 점수 목표의 출발 값은 시작 점수', Math.abs(honor.goal.base - Life.lifeScore(honor.stats)) < 0.11,
  `${honor.goal.base} vs ${Life.lifeScore(honor.stats).toFixed(2)}`);
check('목표 없이 만들면 자유', Life.newGame({ name: '자유', gender: '남' }).goal.id === 'free');
check('모르는 목표 id 는 자유', Life.newGame({ name: 'x', gender: '남', goal: 'nope' }).goal.id === 'free');

/* 시나리오가 출발 값을 바꾸면 그 값이 기준이 된다 (재벌가 = 재산 1억) */
const chaebol = Life.newGame({ name: '재벌', gender: '남', startAge: 1, scenario: 'chaebol', goal: 'asset' });
check('재벌가 자산 목표의 출발 값 = 1억', chaebol.goal.base === 10000, String(chaebol.goal.base));
check('재벌가 자산 진행률 0%', Life.goalProgress(chaebol).pct === 0);

/* ═════════ ③ 진행률 ═════════ */
function withGoal(goal, stats, startAge) {
  const s = Life.newGame({ name: '진행', gender: '남', startAge: startAge || 1, goal });
  const def = Life.goalById(goal);
  if (def.key === 'score') s.goal.base = 30;
  else s.goal.base = 50;
  Object.assign(s.stats, { hp: 50, mental: 50, charm: 50, social: 50, intel: 50, luck: 50, asset: 0 }, stats);
  return s;
}
check('체력 50 → 70 목표에서 60 은 50%', (() => {
  const p = Life.goalProgress(withGoal('health', { hp: 60 }));
  return Math.abs(p.pct - 50) < 0.11;
})());
check('목표에 정확히 닿으면 100% · 달성', (() => {
  const p = Life.goalProgress(withGoal('health', { hp: 70 }));
  return p.pct === 100 && p.done === true && p.left === 0;
})());
check('목표를 넘어도 100% 에서 멈춤', Life.goalProgress(withGoal('health', { hp: 98 })).pct === 100);
check('목표 아래로 떨어지면 0% (마이너스 없음)', Life.goalProgress(withGoal('health', { hp: 20 })).pct === 0);
check('재산 0 → 5억 목표에서 2.5억은 50%', (() => {
  const p = Life.goalProgress(withGoal('asset', { asset: 25000 }));
  return Math.abs(p.pct - 50) < 0.11;
})());
check('재산이 빚이면 0%', Life.goalProgress(withGoal('asset', { asset: -800 })).pct === 0);
check('재산 표기는 억/만원', Life.goalAmountText('asset', 25000) === '2억 5,000만 원', Life.goalAmountText('asset', 25000));
check('점수 표기는 소수 한 자리', Life.goalAmountText('score', 71) === '71점', Life.goalAmountText('score', 71));
check('자유는 진행률이 없음', Life.goalProgress(Life.newGame({ name: 'f', gender: '남' })) === null);

/* ═════════ ④ 페이스 (있어야 할 진행률) ═════════ */
const assetS = Life.newGame({ name: 'p', gender: '남', startAge: 20, goal: 'asset' });
assetS.age = 40;
check('재산 곡선 — 1세 시작 40세는 약 33.7%', Math.abs(Life.goalExpectedPct(assetS) - 33.67) < 0.2, Life.goalExpectedPct(assetS));
assetS.age = 20;
check('재산 곡선 — 1세 시작 20세는 0%(20세까지는 아직 돈을 모을 나이가 아니다)', Life.goalExpectedPct(assetS) === 0, Life.goalExpectedPct(assetS));
assetS.age = 80;
check('재산 곡선 — 80세는 100%', Life.goalExpectedPct(assetS) === 100);
const asset35 = Life.newGame({ name: 'p', gender: '남', startAge: 35, goal: 'asset' });
check('재산 곡선 — 35세 시작은 0%에서 출발(빨간 불 아님)', Life.goalExpectedPct(asset35) === 0, Life.goalExpectedPct(asset35));
asset35.age = 40;
check('재산 곡선 — 35세 시작 40세는 다시 놓은 곡선 약 15%', Math.abs(Life.goalExpectedPct(asset35) - 15.03) < 0.2, Life.goalExpectedPct(asset35));
const hpS = Life.newGame({ name: 'p', gender: '남', startAge: 1, goal: 'health' });
hpS.age = 20;
check('능력치 목표는 나이 비례 — 1→80세 20세는 약 24%', Math.abs(Life.goalExpectedPct(hpS) - (19 / 79) * 100) < 0.11, Life.goalExpectedPct(hpS));

function paceOf(goal, stats, age, startAge) {
  const s = withGoal(goal, stats, startAge || 1);
  s.age = age;
  return Life.goalPace(s);
}
const aheadPace = paceOf('health', { hp: 68 }, 20);
check('20세 체력 68 은 페이스보다 앞섬', aheadPace.level === 'ahead', JSON.stringify(aheadPace));
check('앞섬 문구는 "목표 달성 유력"', /목표 달성 유력/.test(Life.goalPaceText(aheadPace)), Life.goalPaceText(aheadPace));
const behindPace = paceOf('health', { hp: 50 }, 60);
check('60세 체력 50 은 페이스보다 뒤짐', behindPace.level === 'behind', JSON.stringify(behindPace));
check('뒤짐 문구는 부족한 목표를 짚는다', /앞으로 체력을 더 챙겨야/.test(Life.goalPaceText(behindPace)), Life.goalPaceText(behindPace));
const socialPace = paceOf('social', { social: 60 }, 60);
check('받침 없는 목표는 "호감도를"', /호감도를 더 챙겨야/.test(Life.goalPaceText(socialPace)), Life.goalPaceText(socialPace));
const honorPace = paceOf('honor', { hp: 50, mental: 50 }, 60);
check('인생 점수 목표 문구도 자연스럽다', /인생 점수를 더 챙겨야/.test(Life.goalPaceText(honorPace)), Life.goalPaceText(honorPace));
const onPace = paceOf('health', { hp: 55 }, 20);
check('20세 체력 55 는 페이스 근처(on)', onPace.level === 'on', JSON.stringify(onPace));
const donePace = paceOf('health', { hp: 74 }, 40);
check('목표를 넘긴 상태는 done', donePace.level === 'done', donePace.level);
check('자유는 페이스가 없음', Life.goalPace(Life.newGame({ name: 'f', gender: '남' })) === null);

/* ═════════ ⑤ 중간 점검 시점 ═════════ */
const c1 = Life.newGame({ name: 'c', gender: '남', startAge: 1 });
check('1세 시작 — 19→20세에 20세 점검', Life.checkpointDue(19, 20, c1) === 20);
check('1세 시작 — 20→21세에는 없음', Life.checkpointDue(20, 21, c1) === 0);
check('1세 시작 — 39→40세에 40세 점검', Life.checkpointDue(39, 40, c1) === 40);
check('1세 시작 — 59→60세에 60세 점검', Life.checkpointDue(59, 60, c1) === 60);
check('1세 시작 — 60→61세에는 없음', Life.checkpointDue(60, 61, c1) === 0);
check('빠른 모드 점프(17→21)도 20세 점검', Life.checkpointDue(17, 21, c1) === 20);
check('건너뛴 마디는 나중에 되살리지 않음(21→39)', Life.checkpointDue(21, 39, c1) === 0);
const c20 = Life.newGame({ name: 'c', gender: '남', startAge: 20 });
check('20세 시작 — 20세 점검은 건너뜀', Life.checkpointDue(19, 20, c20) === 0);
check('20세 시작 — 40세 점검은 뜸', Life.checkpointDue(39, 40, c20) === 40);
const c35 = Life.newGame({ name: 'c', gender: '남', startAge: 35 });
check('35세 시작 — 40·60세 점검', Life.checkpointDue(39, 40, c35) === 40 && Life.checkpointDue(59, 60, c35) === 60);

/* ═════════ ⑥ 80세 판정 · 요약 ═════════ */
const win = withGoal('asset', { asset: 62000 });
win.age = 80; win.ended = true; win.endingKind = 'life';
const winV = Life.goalVerdict(win);
check('재산 6.2억 → 자산 목표 달성', winV.achieved === true && winV.pct === 100 && winV.left === 0);
check('판정에 목표 이름·능력치 키가 실림', winV.aim === '재산 5억' && winV.key === 'asset');
const lose = withGoal('health', { hp: 61 });
lose.age = 80; lose.ended = true; lose.endingKind = 'life';
const loseV = Life.goalVerdict(lose);
check('체력 61 → 건강 목표 미달 · 9 부족', loseV.achieved === false && loseV.left === 9, String(loseV.left));
check('엔딩 요약(summary.goal)이 같은 판정', (() => {
  const g = Life.summary(lose).goal;
  return g.achieved === false && g.pct === loseV.pct && g.aim === '체력 70';
})());
const freeS = Life.newGame({ name: '자유', gender: '남' });
freeS.age = 80; freeS.ended = true; freeS.endingKind = 'life';
const freeV = Life.goalVerdict(freeS);
check('자유는 달성 판정 대신 인생 등급', freeV.free === true && freeV.achieved === null && /^[SABCD]$/.test(freeV.grade), freeV.grade);
check('자유 요약도 goal 을 갖는다', Life.summary(freeS).goal.free === true);

/* ═════════ ⑦ 밸런스 무변경 ═════════ */
const a = Life.newGame({ name: '같음', gender: '남', startAge: 25, scenario: 'imf', goal: 'health' });
const b = Life.newGame({ name: '같음', gender: '남', startAge: 25, scenario: 'imf', goal: 'free' });
check('목표가 시작 능력치를 바꾸지 않음', JSON.stringify(a.stats) === JSON.stringify(b.stats), JSON.stringify(a.stats));
check('목표가 플래그·시나리오를 바꾸지 않음', JSON.stringify(a.flags) === JSON.stringify(b.flags) && a.scenario === b.scenario);
check('목표가 모드·나이를 바꾸지 않음', a.mode === b.mode && a.age === b.age && a.startAge === b.startAge);
check('목표 선택은 점검 기록을 비운 채 시작', Array.isArray(a.checkpoints) && a.checkpoints.length === 0);

/* ═════════ ⑧ 저장·불러오기·이전 저장본 ═════════ */
const saved = Life.newGame({ name: '저장', gender: '여', startAge: 25, goal: 'social' });
Life.save(saved);
const back = Life.load();
check('저장·불러오기에 목표가 남음', back && back.goal && back.goal.id === 'social' && typeof back.goal.base === 'number',
  back && JSON.stringify(back.goal));
check('불러온 뒤 진행률이 같음', JSON.stringify(Life.goalProgress(back)) === JSON.stringify(Life.goalProgress(saved)));

// 목표가 없던(v6) 저장본 — migrate 가 '자유'로 이어 준다
const oldSave = Life.newGame({ name: '예전', gender: '남', startAge: 30, goal: 'asset' });
delete oldSave.goal;
delete oldSave.checkpoints;
const migrated = Life.migrate(JSON.parse(JSON.stringify(oldSave)));
check('예전 저장본은 자유로 이어짐', migrated.goal.id === 'free' && migrated.goal.target === null, JSON.stringify(migrated.goal));
check('예전 저장본에 점검 기록 배열이 생김', Array.isArray(migrated.checkpoints) && migrated.checkpoints.length === 0);
const badGoal = Life.migrate(Object.assign(JSON.parse(JSON.stringify(oldSave)), { goal: { id: '없는목표', base: 3 } }));
check('망가진 목표 id 는 자유로', badGoal.goal.id === 'free');
const noBase = Life.migrate(Object.assign(JSON.parse(JSON.stringify(oldSave)), { goal: { id: 'health' } }));
check('출발 값이 빠진 목표는 0으로 채움', noBase.goal.id === 'health' && noBase.goal.base === 0);

/* ═════════ ⑨ 또래 평균 점수 (중간 점검 힌트) ═════════ */
check('20세 또래 평균은 졸업 기준표와 같다', Math.abs(Life.peerScoreAt(20) - 33.56) < 0.01, String(Life.peerScoreAt(20)));
check('10세 또래 평균은 초등 기준표', Math.abs(Life.peerScoreAt(10) - 30.99) < 0.01, String(Life.peerScoreAt(10)));
check('25세 이후는 또래 평균이 없음(등급 힌트로)', Life.peerScoreAt(26) === null && Life.peerScoreAt(60) === null);

/* ═════════ 결과 ═════════ */
const fails = results.filter((r) => r.startsWith('FAIL'));
results.forEach((r) => console.log(r));
console.log(`\n🎯 목표·중간 점검 검사: ${results.length - fails.length} / ${results.length} 통과`);
if (fails.length) process.exitCode = 1;
