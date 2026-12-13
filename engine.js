/* ==========================================================================
   금리플랜 — 파킹통장·예적금 세후 실수령 비교기 (engine.js)
   기준일: 2026-12-13 (각 금융사 공시·상품안내 확인분)
   계산 방식:
     · 파킹통장은 잔액 구간별 차등금리 → 구간별로 나눠 단리 계산
     · 이자 = 금액 × 연이율 × (개월 ÷ 12)   ※ 실제 은행은 일 단위(365일) 계산
     · 세금 = 이자 × 원천징수세율 (일반 15.4% = 소득세 14% + 지방소득세 1.4%)
     · 쪼개기 배분: 상품별 한도 구간을 "한계금리"로 정렬해 높은 순서로 채움
       (구간별 금리가 내림차순이므로 이 방식이 최대 이자 배분과 일치)
   의존성 없음. 브라우저(window.RatePlan)와 Node(module.exports) 공용.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RatePlan = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RULES = {
    version: '2026.12.13',
    asOf: '2026-12-13',
    basis: '2026-12-13 각 금융사 공시·상품안내 기준',
    // 원천징수세율(%)
    tax: {
      general: 15.4,     // 소득세 14% + 지방소득세 1.4%
      preferred: 9.5,    // 세금우대종합저축(소득세 9% + 지방세 0.9%) — 신규 가입 중단, 기존 계약만
      exempt: 0          // 비과세종합저축(원금 5,000만원, 2026년부터 65세 이상 + 기초연금 수급자 등)
    },
    depositProtection: 100000000,  // 예금자보호 한도 1인당 1억원 (2025.9.1부터)
    comprehensiveTax: 20000000     // 금융소득 종합과세 기준 2,000만원
  };

  /* ------------------------------------------------------------------------
     상품 프리셋 (2026-12-13 확인)
     tiers: 잔액 구간별 { upTo(원), base(기본 %), pref(우대 %p), youthPref(청년 우대 %p) }
     promo: 가입 후 일정 기간만 적용되는 이벤트 금리 (광주은행)
     ------------------------------------------------------------------------ */
  var PRODUCTS = [
    {
      id: 'kb-mini',
      name: 'KB팡팡mini통장',
      bank: 'KB저축은행',
      kind: '파킹통장',
      bestRate: 8.0,
      cap: 300000,
      capLabel: '30만원',
      tiers: [
        { upTo: 300000, base: 6.0, pref: 2.0 },
        { upTo: 3000000, base: 0.6, pref: 2.0 },
        { upTo: 30000000, base: 0.3, pref: 2.0 },
        { upTo: Infinity, base: 1.0, pref: 0 }
      ],
      prefTotal: 2.0,
      prefItems: [
        ['kiwi멤버십 가입 또는 마케팅 수신 동의', 0.5],
        ['팡팡KB체크카드 월 3회 이상 사용', 0.8],
        ['간편결제 등록 또는 자동이체 2건 이상', 0.7]
      ],
      conditions: [
        '신규 고객 1인 1계좌 (직전 연도 말 여수신 해지 + 당해연도 거래 이력 없음)',
        '우대는 결산기준일 전월 말일 충족 여부로 판정 → 가입 첫 달은 원칙적으로 우대 미적용',
        '우대금리는 3,000만원 이하 금액까지, 초과분은 기본금리만'
      ],
      source: 'KB저축은행 상품안내(2026.12), 디지털타임스 2026-11-29',
      sourceUrl: 'https://www.dt.co.kr/article/12097713'
    },
    {
      id: 'ok-ppang',
      name: 'OK짠테크통장Ⅱ',
      bank: 'OK저축은행',
      kind: '파킹통장',
      group: 'ok',
      bestRate: 7.0,
      cap: 500000,
      capLabel: '50만원',
      tiers: [
        { upTo: 500000, base: 5.0, pref: 2.0 },
        { upTo: 5000000, base: 0.8, pref: 2.0 },
        { upTo: 50000000, base: 0.1, pref: 2.0 },
        { upTo: Infinity, base: 1.0, pref: 0 }
      ],
      prefTotal: 2.0,
      prefItems: [
        ['4대페이(토스·카카오페이·페이코·네이버페이) 또는 카드 결제계좌 등록', 1.8],
        ['마케팅 동의(SMS·전화 모두)', 0.2]
      ],
      conditions: [
        'OK저축은행 보통예금 미보유 개인 1인 1계좌',
        '우대금리는 5,000만원 이하 금액까지',
        '페이 등록은 등록일 다음날+1일, 마케팅 동의는 개설일+2일부터 적용'
      ],
      source: 'OK저축은행 상품안내(2026.12), 한국경제 2026-10-13',
      sourceUrl: 'https://www.oksavingsbank.com/product/withdraw/free.jsp'
    },
    {
      id: 'sbi-life',
      name: '생활파킹통장',
      bank: '교보SBI저축은행',
      kind: '파킹통장',
      bestRate: 7.7,
      cap: 2000000,
      capLabel: '200만원',
      tiers: [
        { upTo: 2000000, base: 2.7, pref: 4.5, youthPref: 0.5 },
        { upTo: 100000000, base: 1.7, pref: 0 },
        { upTo: Infinity, base: 0.2, pref: 0 }
      ],
      prefTotal: 5.0,
      prefItems: [
        ['신규 고객(예·적금 첫 가입) — 가입일부터 1년', 4.0],
        ['만 39세 이하(가입 시점)', 0.5],
        ['간편결제 결제계좌 등록(토스·카카오페이·페이코·네이버페이·배민페이)', 0.5]
      ],
      conditions: [
        '비대면 전용(사이다뱅크 앱), 1인 1계좌, 17세 이상 내국인',
        '우대금리는 200만원 이하 금액까지만',
        '신규 고객 우대 4.0%p는 가입일부터 1년 한정 → 만 40세 이상은 최고 7.2%'
      ],
      source: 'Npay 계좌 상품안내(2026.12), 한국경제 2026-08-12',
      sourceUrl: 'https://www.hankyung.com/article/2026081259281'
    },
    {
      id: 'gj-wa',
      name: '매일이자Wa파킹통장',
      bank: '광주은행',
      kind: '파킹통장',
      bestRate: 7.0,
      cap: 300000,
      capLabel: '30만원',
      tiers: [
        { upTo: Infinity, base: 2.5, pref: 0 }
      ],
      // 가입일부터 3개월간 이벤트 금리 (2026.12.1~2027.1.31 가입분)
      promo: {
        months: 3,
        tiers: [
          { upTo: 300000, base: 7.0, pref: 0 },
          { upTo: Infinity, base: 3.0, pref: 0 }
        ]
      },
      promoNote: '가입일부터 3개월만 7.00% / 30만원 초과 3.00%, 3개월 뒤에는 2.50%',
      prefTotal: 0,
      prefItems: [
        ['이벤트 우대(가입 후 3개월) — 30만원 이하 4.5%p', 4.5],
        ['이벤트 우대 — 30만원 초과 0.5%p', 0.5]
      ],
      conditions: [
        '가입일 직전 1개월간 광주은행 입출금예금 보유 이력이 없거나, 잔액 10만원 이하·3개월 무거래',
        '365파킹통장과 중복 가입 불가',
        '우대는 2026.12.1~2027.1.31 가입분에 한해 3개월'
      ],
      source: '광주은행 상품안내(2026.12), Npay 계좌 상세',
      sourceUrl: 'https://pay.naver.com/savings/detail/cea17645c7bdd908bad8adfaffe213cd'
    },
    {
      id: 'ok-danal',
      name: 'OK×다날다모음통장',
      bank: 'OK저축은행',
      kind: '파킹통장',
      group: 'ok',
      groupNote: 'OK저축은행 보통예금 1인 1계좌 → 짠테크통장Ⅱ와 동시 보유 불가',
      bestRate: 7.0,
      cap: 500000,
      capLabel: '50만원',
      tiers: [
        { upTo: 500000, base: 5.0, pref: 2.0 },
        { upTo: 5000000, base: 0.8, pref: 2.0 },
        { upTo: 50000000, base: 0.1, pref: 2.0 },
        { upTo: Infinity, base: 1.0, pref: 0 }
      ],
      prefTotal: 2.0,
      prefItems: [
        ['다모음캐시 결제계좌 등록', 1.8],
        ['마케팅 동의(SMS·전화 모두)', 0.2]
      ],
      conditions: [
        'OK저축은행 보통예금 1인 1계좌 → OK짠테크통장Ⅱ와 동시에 보유할 수 없음',
        '다날 다모음 앱에서만 개설(OK저축은행 보통예금 미보유 개인)',
        '우대금리는 5,000만원 이하 금액까지',
        '다모음캐시(선불충전금)에 이자를 주는 구조'
      ],
      source: 'OK저축은행·다날 상품안내(2026.12), 이투데이 2026-03-04',
      sourceUrl: 'https://www.etoday.co.kr/news/view/2561718'
    },
    {
      id: 'custom-parking',
      name: '직접 입력 파킹통장',
      bank: '내 통장',
      kind: '파킹통장',
      bestRate: 3.0,
      cap: Infinity,
      capLabel: '한도 없음',
      tiers: [{ upTo: Infinity, base: 3.0, pref: 0 }],
      prefTotal: 0,
      prefItems: [],
      conditions: ['금리와 조건을 직접 넣어 비교하는 칸입니다 (기본 3.00%)'],
      source: '직접 입력',
      sourceUrl: '',
      custom: true
    }
  ];

  /* ------------------------------------------------------------------------
     숫자·표시 도우미
     ------------------------------------------------------------------------ */
  function num(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : 0;
  }
  function comma(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtWon(n) {
    return comma(n) + '원';
  }
  function fmtMan(n) {
    var won = Math.round(n);
    var man = won / 10000;
    if (Math.abs(man) >= 10000) return comma(man) + '만원';
    if (Number.isInteger(man)) return comma(man) + '만원';
    return comma(won) + '원';
  }
  function fmtPct(n, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    var v = Math.round(n * Math.pow(10, d)) / Math.pow(10, d);
    return (Number.isInteger(v) ? String(v) : v.toFixed(d)) + '%';
  }
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function productById(id) {
    for (var i = 0; i < PRODUCTS.length; i++) {
      if (PRODUCTS[i].id === id) return PRODUCTS[i];
    }
    return null;
  }

  /* ------------------------------------------------------------------------
     과세
     ------------------------------------------------------------------------ */
  function taxRateOf(input) {
    input = input || {};
    var mode = input.taxMode || 'general';
    if (mode === 'exempt') return RULES.tax.exempt;
    if (mode === 'preferred') return RULES.tax.preferred;
    if (mode === 'custom') {
      var r = Number(input.taxRate);
      return isFinite(r) ? clamp(r, 0, 100) : RULES.tax.general;
    }
    return RULES.tax.general;
  }

  function taxOf(interest, rate) {
    return Math.round(num(interest) * (num(rate) / 100));
  }

  /* ------------------------------------------------------------------------
     상품별 이자
     ------------------------------------------------------------------------ */
  function rateOfTier(tier, opts) {
    var r = tier.base + (opts.usePref ? (tier.pref || 0) : 0);
    if (opts.youth && tier.youthPref) r += tier.youthPref;
    return r;
  }

  /** 기간을 (이벤트 기간 / 이후 기간)으로 나눈다 */
  function phasesOf(p, months, opts) {
    var total = num(months);
    if (!total) return [];
    if (!p.promo) return [{ months: total, tiers: p.tiers }];
    var pm = Math.min(p.promo.months, total);
    var out = [];
    if (pm > 0) out.push({ months: pm, tiers: p.promo.tiers });
    if (total - pm > 0) out.push({ months: total - pm, tiers: p.tiers });
    return out;
  }

  /** 특정 시점 잔액 x에 적용되는 연이율(%) */
  function rateAt(tiers, x, opts) {
    for (var i = 0; i < tiers.length; i++) {
      if (x <= tiers[i].upTo) return rateOfTier(tiers[i], opts);
    }
    return 0;
  }

  /** 상품 하나에 amount를 months 동안 넣었을 때 세전 이자(원, 실수) */
  function grossInterest(p, amount, months, opts) {
    opts = opts || {};
    var amt = num(amount);
    var total = num(months);
    if (!amt || !total || !p) return 0;
    var sum = 0;
    var phases = phasesOf(p, total, opts);
    phases.forEach(function (ph) {
      var prev = 0;
      ph.tiers.forEach(function (t) {
        var seg = Math.max(0, Math.min(amt, t.upTo) - prev);
        if (seg > 0) {
          sum += seg * (rateOfTier(t, opts) / 100) * (ph.months / 12);
        }
        prev = t.upTo;
      });
    });
    return sum;
  }

  /** amount 구간에서의 한계 연이율(%) 목록 — 쪼개기 배분의 재료 */
  function marginalSegments(p, months, opts) {
    var total = num(months);
    if (!total) return [];
    var phases = phasesOf(p, total, opts);
    var bounds = [0];
    phases.forEach(function (ph) {
      ph.tiers.forEach(function (t) {
        if (isFinite(t.upTo) && t.upTo > 0) bounds.push(t.upTo);
      });
    });
    bounds = bounds.filter(function (v, i, arr) {
      return arr.indexOf(v) === i;
    }).sort(function (a, b) { return a - b; });
    if (bounds[bounds.length - 1] !== Infinity) bounds.push(Infinity);

    var segs = [];
    for (var i = 0; i < bounds.length - 1; i++) {
      var lo = bounds[i];
      var hi = bounds[i + 1];
      var rate = 0;
      phases.forEach(function (ph) {
        rate += (ph.months / total) * rateAt(ph.tiers, lo + 1, opts);
      });
      segs.push({ lo: lo, hi: hi, size: hi - lo, rate: rate });
    }
    return segs;
  }

  /* ------------------------------------------------------------------------
     배분(쪼개기) 계산
     ------------------------------------------------------------------------ */
  function eligibleProducts(input) {
    input = input || {};
    var excluded = input.excluded || [];
    var includeCustom = !!input.includeCustom;
    var seenGroup = {};
    return PRODUCTS.filter(function (p) {
      if (excluded.indexOf(p.id) >= 0) return false;
      if (p.custom && !includeCustom) return false;
      if (p.group) {
        if (seenGroup[p.group]) return false;
        seenGroup[p.group] = true;
      }
      return true;
    });
  }

  /** 같은 그룹(예: OK저축은행 1인 1계좌)에서 밀려난 상품 */
  function groupSkipped(input) {
    input = input || {};
    var excluded = input.excluded || [];
    var out = [];
    var seenGroup = {};
    PRODUCTS.forEach(function (p) {
      if (excluded.indexOf(p.id) >= 0 || p.custom) return;
      if (!p.group) return;
      if (seenGroup[p.group]) {
        out.push({ id: p.id, name: p.name, bank: p.bank, reason: p.groupNote || '같은 금융사 1인 1계좌' });
      } else {
        seenGroup[p.group] = true;
      }
    });
    return out;
  }

  function productWithRate(p, input) {
    if (!p.custom) return p;
    var rate = Number(input && input.custom && input.custom.parkingRate);
    if (!isFinite(rate) || rate < 0) rate = p.bestRate;
    var copy = {};
    for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) copy[k] = p[k];
    copy.bestRate = rate;
    copy.tiers = [{ upTo: Infinity, base: rate, pref: 0 }];
    return copy;
  }

  /** 쪼개기 최적 배분 — 높은 한계금리 구간부터 채운다 */
  function allocate(input) {
    var amount = num(input.amount);
    var months = num(input.months) || 12;
    var opts = { usePref: input.usePref !== false, youth: !!input.youth };
    var list = eligibleProducts(input).map(function (p) {
      return productWithRate(p, input);
    });

    var segs = [];
    list.forEach(function (p, order) {
      marginalSegments(p, months, opts).forEach(function (s) {
        segs.push({ product: p, lo: s.lo, hi: s.hi, size: s.size, rate: s.rate, order: order });
      });
    });
    segs.sort(function (a, b) {
      if (b.rate !== a.rate) return b.rate - a.rate;
      return a.order - b.order;
    });

    var left = amount;
    var byProduct = {};
    var order = [];
    segs.forEach(function (s) {
      if (left <= 0) return;
      var take = Math.min(left, s.size);
      if (take <= 0) return;
      if (!byProduct[s.product.id]) {
        byProduct[s.product.id] = {
          product: s.product, amount: 0, rate: 0, interest: 0, tiers: []
        };
        order.push(s.product.id);
      }
      byProduct[s.product.id].amount += take;
      byProduct[s.product.id].tiers.push({ amount: take, rate: s.rate, lo: s.lo });
      left -= take;
    });

    var allocations = order.map(function (id, idx) {
      var a = byProduct[id];
      var p = a.product;
      var blended = a.amount > 0
        ? a.tiers.reduce(function (s, t) { return s + t.amount * t.rate; }, 0) / a.amount
        : 0;
      return {
        id: p.id,
        name: p.name,
        bank: p.bank,
        kind: p.kind,
        order: idx + 1,
        amount: Math.round(a.amount),
        rate: blended,
        cap: p.cap,
        capLabel: p.capLabel,
        interest: Math.round(grossInterest(p, a.amount, months, opts)),
        parts: a.tiers.map(function (t) {
          return { amount: Math.round(t.amount), rate: t.rate };
        }),
        conditions: p.conditions,
        note: p.custom ? '직접 입력한 금리' : (p.promo ? '3개월 이벤트 금리 반영' : '')
      };
    });

    return { allocations: allocations, unallocated: Math.round(left) };
  }

  /* ------------------------------------------------------------------------
     전체 계산
     ------------------------------------------------------------------------ */
  function calculate(input) {
    input = input || {};
    var amount = num(input.amount);
    var months = num(input.months);
    if (!months) months = 12;
    var taxMode = input.taxMode || 'general';
    var taxRate = taxRateOf(input);
    var opts = { usePref: input.usePref !== false, youth: !!input.youth };

    var split = allocate({
      amount: amount, months: months, usePref: opts.usePref,
      youth: opts.youth, excluded: input.excluded, custom: input.custom,
      includeCustom: input.includeCustom
    });

    var grossSum = split.allocations.reduce(function (s, a) { return s + a.interest; }, 0);
    var tax = taxOf(grossSum, taxRate);
    var net = grossSum - tax;

    /* 단일 상품에 전액 넣었을 때 */
    var singles = eligibleProducts({ excluded: input.excluded, includeCustom: input.includeCustom }).map(function (p0) {
      var p = productWithRate(p0, input);
      var g = Math.round(grossInterest(p, amount, months, opts));
      var t = taxOf(g, taxRate);
      return {
        id: p.id, name: p.name, bank: p.bank,
        cap: p.cap, capLabel: p.capLabel, bestRate: p.bestRate,
        interest: g, tax: t, net: g - t,
        effRate: amount && months ? (g / amount) * (12 / months) * 100 : 0,
        netEffRate: amount && months ? ((g - t) / amount) * (12 / months) * 100 : 0
      };
    }).sort(function (a, b) { return b.interest - a.interest; });

    var bestSingle = singles.length ? singles[0] : null;

    /* 직접 입력 슬롯 */
    var c = input.custom || {};
    var depRate = Number(c.depositRate);
    if (!isFinite(depRate) || depRate < 0) depRate = 3.0;
    var depGross = Math.round(amount * (depRate / 100) * (months / 12));
    var depTax = taxOf(depGross, taxRate);

    var monthly = Number(c.savingMonthly);
    if (!isFinite(monthly) || monthly <= 0) monthly = Math.round(amount / months);
    var savRate = Number(c.savingRate);
    if (!isFinite(savRate) || savRate < 0) savRate = 3.5;
    var savGross = Math.round(monthly * (savRate / 100) * (months * (months + 1) / 2) / 12);
    var savTax = taxOf(savGross, taxRate);

    return {
      ok: true,
      asOf: RULES.asOf,
      amount: amount,
      months: months,
      taxMode: taxMode,
      taxRate: taxRate,
      usePref: opts.usePref,
      youth: opts.youth,

      split: {
        allocations: split.allocations,
        unallocated: split.unallocated,
        gross: grossSum,
        tax: tax,
        net: net,
        effRate: amount && months ? (grossSum / amount) * (12 / months) * 100 : 0,
        netEffRate: amount && months ? (net / amount) * (12 / months) * 100 : 0,
        monthlyNet: months ? net / months : 0,
        monthlyGross: months ? grossSum / months : 0
      },
      singles: singles,
      skippedByGroup: groupSkipped(input),
      bestSingle: bestSingle,
      gainVsBestSingle: bestSingle ? grossSum - bestSingle.interest : 0,
      gainNetVsBestSingle: bestSingle ? net - bestSingle.net : 0,

      deposit: {
        rate: depRate, gross: depGross, tax: depTax, net: depGross - depTax,
        effRate: depRate,
        netEffRate: amount && months ? ((depGross - depTax) / amount) * (12 / months) * 100 : 0
      },
      saving: {
        monthly: monthly, rate: savRate, months: months,
        principal: monthly * months,
        gross: savGross, tax: savTax, net: savGross - savTax,
        effRate: monthly * months && months
          ? (savGross / (monthly * months)) * (12 / months) * 100 : 0,
        netEffRate: monthly * months && months
          ? ((savGross - savTax) / (monthly * months)) * (12 / months) * 100 : 0
      }
    };
  }

  /* ------------------------------------------------------------------------
     요약 문구
     ------------------------------------------------------------------------ */
  function summaryText(res, opts) {
    opts = opts || {};
    if (!res || !res.ok) return '계산 결과가 없습니다.';
    var L = [];
    L.push('[금리플랜 — 파킹통장·예적금 세후 실수령 비교]');
    L.push('· 예치금 ' + fmtMan(res.amount) + ' · ' + res.months + '개월 · 과세 ' +
      (res.taxMode === 'exempt' ? '비과세(0%)'
        : res.taxMode === 'preferred' ? '세금우대(9.5%)'
          : res.taxMode === 'custom' ? '직접 입력(' + fmtPct(res.taxRate, 1) + ')'
            : '일반(15.4%)') +
      (res.usePref ? ' · 우대금리 포함' : ' · 기본금리만'));
    L.push('');
    L.push('▸ 쪼개기 배분 (세전 ' + fmtWon(res.split.gross) + ' / 세금 ' + fmtWon(res.split.tax) + ')');
    L.push('  세후 이자 ' + fmtWon(res.split.net) + ' · 월 평균 ' + fmtWon(res.split.monthlyNet) +
      ' · 실효 ' + fmtPct(res.split.netEffRate) + '(세후)');
    res.split.allocations.forEach(function (a) {
      L.push('  ' + a.order + '. ' + a.bank + ' ' + a.name + ' → ' + fmtMan(a.amount) +
        ' @ ' + fmtPct(a.rate) + ' → 세전 ' + fmtWon(a.interest));
    });
    if (res.bestSingle) {
      L.push('▸ 한 통장에 전액: ' + res.bestSingle.bank + ' ' + res.bestSingle.name +
        ' → 세후 ' + fmtWon(res.bestSingle.net) + '(실효 ' + fmtPct(res.bestSingle.netEffRate) + ')');
      L.push('▸ 쪼개면 세후 ' + fmtWon(res.gainNetVsBestSingle) + ' 더 받음');
    }
    L.push('▸ 정기예금 ' + fmtPct(res.deposit.rate) + ' → 세후 ' + fmtWon(res.deposit.net) +
      ' / 적금 월 ' + fmtMan(res.saving.monthly) + ' @ ' + fmtPct(res.saving.rate) +
      ' → 세후 ' + fmtWon(res.saving.net));
    L.push('');
    L.push('※ 2026-12-13 금리 기준, 단리·월할 계산. 실제 이자는 일 단위(365일)와 우대 적용 시점에 따라 다를 수 있습니다.');
    return L.join('\n');
  }

  /* ------------------------------------------------------------------------
     URL 상태
     ------------------------------------------------------------------------ */
  function encode(st) {
    st = st || {};
    var q = [];
    function add(k, v) {
      if (v === undefined || v === null || v === '') return;
      q.push(k + '=' + encodeURIComponent(v));
    }
    add('amt', Math.round(num(st.amount) / 10000));
    add('m', num(st.months) || 12);
    add('tax', st.taxMode === 'custom' ? num(st.taxRate) : st.taxMode);
    add('pref', st.usePref === false ? 0 : 1);
    if (st.youth) add('youth', 1);
    if (st.includeCustom) add('cus', 1);
    if (st.excluded && st.excluded.length) add('off', st.excluded.join(','));
    var c = st.custom || {};
    if (c.parkingRate !== undefined) add('cpr', c.parkingRate);
    if (c.depositRate !== undefined) add('dr', c.depositRate);
    var sm = Math.round(num(c.savingMonthly) / 10000);
    if (sm) add('sm', sm);
    if (c.savingRate !== undefined) add('sr', c.savingRate);
    return '?' + q.join('&');
  }

  function decode(search) {
    var s = String(search || '');
    if (s.charAt(0) === '?') s = s.slice(1);
    var out = {};
    s.split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = i < 0 ? kv : kv.slice(0, i);
      var v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
      if (k === 'amt') out.amount = num(v) * 10000;
      else if (k === 'm') out.months = num(v) || 12;
      else if (k === 'tax') {
        if (v === 'general' || v === 'preferred' || v === 'exempt') out.taxMode = v;
        else if (v !== '') { out.taxMode = 'custom'; out.taxRate = Number(v); }
      } else if (k === 'pref') out.usePref = v !== '0';
      else if (k === 'youth') out.youth = v === '1';
      else if (k === 'cus') out.includeCustom = v === '1';
      else if (k === 'off') out.excluded = v.split(',').filter(Boolean);
      else if (k === 'cpr') out.custom = Object.assign(out.custom || {}, { parkingRate: Number(v) });
      else if (k === 'dr') out.custom = Object.assign(out.custom || {}, { depositRate: Number(v) });
      else if (k === 'sm') out.custom = Object.assign(out.custom || {}, { savingMonthly: num(v) * 10000 });
      else if (k === 'sr') out.custom = Object.assign(out.custom || {}, { savingRate: Number(v) });
    });
    return out;
  }

  return {
    RULES: RULES,
    PRODUCTS: PRODUCTS,
    productById: productById,
    taxRateOf: taxRateOf,
    taxOf: taxOf,
    grossInterest: grossInterest,
    rateAt: rateAt,
    marginalSegments: marginalSegments,
    eligibleProducts: eligibleProducts,
    groupSkipped: groupSkipped,
    allocate: allocate,
    calculate: calculate,
    summaryText: summaryText,
    encode: encode,
    decode: decode,
    comma: comma,
    fmtWon: fmtWon,
    fmtMan: fmtMan,
    fmtPct: fmtPct,
    num: num
  };
});
