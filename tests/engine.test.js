/* ==========================================================================
   금리플랜 엔진 회귀 검사 (engine.test.js)

   돌리는 법
     python3 tools/run-tests-dukpy.py     # Node 없이 (dukpy). rates.json 을 주입해 준다
     node tests/engine.test.js             # Node 가 있을 때

   기준값의 근거
     · 1,000만원·12개월 KB 단독: 세전 255,200원 · 세후 215,899원 · 실효 2.55%
       — 화면 FAQ·메타 설명에 적어 둔 값과 같은 수 (계산이 바뀌면 문구도 같이 고쳐야 한다)
     · 나머지 숫자는 수집 프리셋 구간표로 다시 계산한 값 (구간표가 바뀌면 이 값도 같이 고쳐야 한다)
     · 기준일(asOf) 검사는 날짜를 박지 않고 rates.json 의 asOf 와 대조한다 — 수집기가 날마다
       asOf 를 올려도 회귀 검사가 깨지지 않고, engine.js 의 기준일이 수집본과 같은지를 본다
   ========================================================================== */
(function () {
  'use strict';

  var E = (typeof RatePlan !== 'undefined') ? RatePlan
    : (typeof require === 'function' ? require('../engine.js') : null);
  var RATES = (typeof __RATES_JSON__ !== 'undefined') ? __RATES_JSON__
    : (typeof require === 'function' ? require('../rates.json') : null);

  var out = [];
  function push(name, ok, actual, expected) {
    out.push({ name: name, ok: !!ok, actual: actual, expected: expected });
  }
  function eq(name, actual, expected) {
    push(name, JSON.stringify(actual) === JSON.stringify(expected), actual, expected);
  }
  function ok(name, cond, detail) {
    push(name, !!cond, detail === undefined ? null : detail, 'truthy');
  }
  function round2(n) { return Math.round(n * 100) / 100; }

  if (!E) {
    push('engine.js 를 불러오지 못함', false, null, 'RatePlan');
    return JSON.stringify(out);
  }

  var base = { taxMode: 'general', usePref: true, youth: false, includeCustom: false, custom: {} };
  function calc(extra) {
    var input = { amount: 10000000, months: 12 };
    for (var k in base) input[k] = base[k];
    for (var j in extra) input[j] = extra[j];
    return E.calculate(input);
  }
  var KB_ONLY = ['ok-ppang', 'sbi-life', 'gj-wa', 'ok-danal'];

  /* ---------- 1. 내장 프리셋 기준값 ---------- */
  var AS_OF = (RATES && RATES.asOf) ? RATES.asOf : E.RULES.asOf;
  var AS = AS_OF.split('-');
  eq('기준일(RULES.asOf) = rates.json asOf', E.RULES.asOf, AS_OF);
  eq('기준일 표기 4형', [E.fmtAsOf('ko'), E.fmtAsOf('dot'), E.fmtAsOf('iso'), E.fmtAsOf('compact')],
    [AS[0] + '년 ' + parseInt(AS[1], 10) + '월 ' + parseInt(AS[2], 10) + '일',
      AS[0] + '.' + AS[1] + '.' + AS[2], AS_OF, AS[0] + AS[1] + AS[2]]);

  var kb = calc({ excluded: KB_ONLY });
  eq('KB 단독 상품', kb.singles[0].id, 'kb-mini');
  eq('KB 단독 1,000만원 1년 세전이자', kb.singles[0].interest, 255200);
  eq('KB 단독 1,000만원 1년 세후이자', kb.singles[0].net, 215899);
  eq('KB 단독 실효금리', round2(kb.singles[0].effRate), 2.55);

  var all = calc({ excluded: [] });
  eq('쪼개기 세전·세금·세후', [all.split.gross, all.split.tax, all.split.net], [402875, 62043, 340832]);
  eq('쪼개기 세후 실효', round2(all.split.netEffRate), 3.41);
  eq('한 통장 최고 상품', [all.bestSingle.id, all.bestSingle.net], ['sbi-life', 236880]);
  eq('쪼개면 더 받는 세후 차액', all.gainNetVsBestSingle, 103952);
  eq('배분 금액 합계 = 예치금',
    all.split.allocations.reduce(function (s, a) { return s + a.amount; }, 0), 10000000);
  eq('배분 상품 수', all.split.allocations.length, 4);

  var small = calc({ amount: 1000000, months: 6, excluded: [] });
  eq('100만원 6개월 세전·세후', [small.split.gross, small.split.net], [37200, 31471]);
  eq('100만원 6개월 최고 단독', [small.bestSingle.id, small.bestSingle.net], ['sbi-life', 30456]);

  var misc = calc({ excluded: [] });
  eq('정기예금 3.2% 세전·세후', [misc.deposit.gross, misc.deposit.net], [300000, 253800]);
  eq('적금 월 83.3만원 3.5% 세전·세후', [misc.saving.gross, misc.saving.net], [189583, 160387]);

  var sum = E.summaryText(all);
  ok('요약 문구에 기준일(ISO)', sum.indexOf(AS_OF) >= 0, sum.slice(-90));

  /* ---------- 2. rates.json 채택 ---------- */
  ok('rates.json 있음', !!RATES, typeof RATES);
  if (RATES) {
    eq('rates.json schema', RATES.schema, 'planlab-rates/1');
    eq('rates.json asOf = 내장 기준일', RATES.asOf, E.RULES.asOf);

    var before = JSON.stringify(calc({ excluded: [] }));
    var rep = E.applyRates(RATES);
    ok('applyRates 채택 성공', rep.ok, rep.reason);
    eq('채택 상품 5종', rep.applied.slice().sort(),
      ['gj-wa', 'kb-mini', 'ok-danal', 'ok-ppang', 'sbi-life']);
    eq('건너뜀 없음', rep.skipped, []);
    eq('모르는 상품 없음', rep.ignored, []);
    eq('기준일 갱신', E.RULES.asOf, RATES.asOf);
    ok('수집 시각 기록', !!E.RULES.ratesGeneratedAt, E.RULES.ratesGeneratedAt);
    eq('채택 뒤 계산 결과 동일', JSON.stringify(calc({ excluded: [] })), before);

    var gj = E.productById('gj-wa');
    eq('광주은행 마지막 구간 upTo = Infinity(null 를 Infinity 로)', gj.tiers[gj.tiers.length - 1].upTo === Infinity, true);
    eq('광주은행 이벤트 3개월', gj.promo.months, 3);
    eq('광주은행 이벤트 첫 한도', gj.promo.tiers[0].upTo, 300000);
    eq('광주은행 기본금리', gj.tiers[0].base, 2.5);

    var sbi = E.productById('sbi-life');
    eq('교보SBI 청년 우대 보존', sbi.tiers[0].youthPref, 0.5);
    eq('교보SBI 우대 합계', [sbi.tiers[0].base, sbi.tiers[0].pref], [2.7, 4.5]);

    var kb2 = E.productById('kb-mini');
    eq('KB 한도·최고금리', [kb2.cap, kb2.capLabel, kb2.bestRate], [300000, '30만원', 8]);

    /* ---------- 3. 이상한 수집본은 거부·건너뛰기 ---------- */
    var r1 = E.applyRates({ schema: 'other/9', asOf: '2026-12-20', products: RATES.products });
    eq('schema 불일치 거부', [r1.ok, /schema/.test(r1.reason)], [false, true]);
    eq('거부 시 기준일 유지', E.RULES.asOf, AS_OF);

    var r2 = E.applyRates({ schema: 'planlab-rates/1', asOf: '2026/12/20', products: RATES.products });
    eq('asOf 형식 오류 거부', [r2.ok, /asOf/.test(r2.reason)], [false, true]);

    var r3 = E.applyRates(null);
    eq('null 거부', r3.ok, false);

    var copy = JSON.parse(JSON.stringify(RATES));
    copy.products[0].bestRate = 9.9;          /* 최고금리 조작 */
    var r4 = E.applyRates(copy);
    eq('최고금리 불일치 상품은 건너뜀', r4.applied.length, 4);
    ok('건너뛴 이유에 최고금리', r4.skipped.join(',').indexOf('최고금리') >= 0, r4.skipped);
    eq('건너뛴 상품은 내장값 유지', E.productById('kb-mini').bestRate, 8);

    var copy2 = JSON.parse(JSON.stringify(RATES));
    copy2.products[1].tiers = [{ upTo: 5000000, base: 0.8, pref: 2 }, { upTo: 500000, base: 5, pref: 2 }];
    var r5 = E.applyRates(copy2);
    eq('구간 순서가 뒤집힌 상품 건너뜀', r5.applied.length, 4);
    ok('건너뛴 이유에 값 오류', r5.skipped.join(',').indexOf('ok-ppang') >= 0, r5.skipped);

    var copy3 = JSON.parse(JSON.stringify(RATES));
    copy3.products[3].promoMonths = 0;
    var r6 = E.applyRates(copy3);
    eq('이벤트 기간 0인 상품 건너뜀', r6.applied.length, 4);
    ok('광주은행 건너뜀', r6.skipped.join(',').indexOf('gj-wa') >= 0, r6.skipped);

    var staleOnly = {
      schema: 'planlab-rates/1', asOf: '2026-12-20',
      products: [{ id: 'ok-ppang', status: 'stale', bestRate: 7, cap: 500000, capLabel: '50만원',
        tiers: [{ upTo: 500000, base: 5, pref: 2 }, { upTo: null, base: 1, pref: 0 }] }]
    };
    var r7 = E.applyRates(staleOnly);
    eq('stale 만 있으면 채택 안 함', [r7.ok, r7.skipped.length], [false, 1]);
    eq('채택이 없으면 기준일도 그대로', E.RULES.asOf, AS_OF);

    var r8 = E.applyRates({ schema: 'planlab-rates/1', asOf: '2026-12-20',
      products: [{ id: 'no-such-product', bestRate: 5, tiers: [{ upTo: null, base: 5, pref: 0 }] }] });
    eq('모르는 상품은 무시', [r8.ok, r8.ignored], [false, ['no-such-product']]);
  }

  var json = JSON.stringify(out);
  if (typeof module === 'object' && module.exports) {
    var fails = out.filter(function (r) { return !r.ok; });
    fails.forEach(function (r) {
      console.log('FAIL | ' + r.name + '\n  실제: ' + JSON.stringify(r.actual) + '\n  기대: ' + JSON.stringify(r.expected));
    });
    console.log(out.length + '개 검사 · 통과 ' + (out.length - fails.length) + ' · 실패 ' + fails.length);
    module.exports = out;
  }
  return json;
})()
