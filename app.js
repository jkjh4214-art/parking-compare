/* ==========================================================================
   금리플랜 — 화면 동작 (app.js)
   계산은 engine.js(RatePlan)가 전담. 여기서는 입력·표시·공유만 다룬다.
   ========================================================================== */
(function () {
  'use strict';

  var E = window.RatePlan;
  if (!E) return;

  var MAN = 10000;
  var $ = function (id) { return document.getElementById(id); };
  var has = function (id) { return !!document.getElementById(id); };

  var state = {
    amount: 10000000,
    months: 12,
    taxMode: 'general',
    taxRate: 15.4,
    usePref: true,
    youth: false,
    excluded: [],
    includeCustom: false,
    custom: { parkingRate: 3.0, depositRate: 3.2, savingMonthly: 833333, savingRate: 3.5 }
  };

  var lastResult = null;

  /* ── 숫자·문자 도우미 ─────────────────────────────────── */
  function digitsOnly(s) {
    return String(s == null ? '' : s).replace(/[^\d]/g, '');
  }
  function toWonFromMan(s) {
    var d = digitsOnly(s);
    if (!d) return 0;
    return Math.min(Number(d), 1000000000) * MAN; // 최대 10억원
  }
  function toNum(el, fallback) {
    if (!el) return fallback;
    var v = Number(String(el.value).replace(/,/g, ''));
    return isFinite(v) ? v : fallback;
  }
  function setText(id, v) {
    var el = $(id);
    if (el) el.textContent = v;
  }
  function won(n) { return E.fmtWon(n); }
  function pct(n) { return E.fmtPct(n); }

  /* ── 입력 반영 ───────────────────────────────────────── */
  function syncFromInputs() {
    state.amount = toWonFromMan($('amount').value);
    state.taxMode = $('tax').value;
    if (state.taxMode === 'custom') {
      var tr = toNum($('tax-rate'), 15.4);
      state.taxRate = Math.max(0, Math.min(100, tr));
    } else state.taxRate = E.taxRateOf({ taxMode: state.taxMode });
    state.usePref = $('pref').checked;
    state.youth = $('youth').checked;
    state.includeCustom = $('custom-on').checked;
    state.custom.parkingRate = toNum($('custom-rate'), 3.0);
    state.custom.depositRate = toNum($('dep-rate'), 3.2);
    state.custom.savingMonthly = toWonFromMan($('sav-monthly').value);
    state.custom.savingRate = toNum($('sav-rate'), 3.5);

    var ex = [];
    document.querySelectorAll('#product-list input[type="checkbox"]').forEach(function (cb) {
      if (!cb.checked) ex.push(cb.value);
    });
    state.excluded = ex;
  }

  function syncInputs() {
    $('amount').value = E.comma(Math.round(state.amount / MAN));
    $('tax').value = state.taxMode;
    $('tax-rate').value = state.taxRate;
    $('pref').checked = state.usePref;
    $('youth').checked = state.youth;
    $('custom-on').checked = state.includeCustom;
    $('custom-rate').value = state.custom.parkingRate;
    $('dep-rate').value = state.custom.depositRate;
    $('sav-monthly').value = E.comma(Math.round(state.custom.savingMonthly / MAN));
    $('sav-rate').value = state.custom.savingRate;
    document.querySelectorAll('#product-list input[type="checkbox"]').forEach(function (cb) {
      cb.checked = state.excluded.indexOf(cb.value) < 0;
    });
  }

  /* ── 상품 카드 ───────────────────────────────────────── */
  function tierColor(i) {
    var palette = ['#b45309', '#d97706', '#f59e0b', '#d6c7ae', '#cbd5e1'];
    return palette[Math.min(i, palette.length - 1)];
  }

  function tierBars(p) {
    var tiers = p.promo ? p.promo.tiers : p.tiers;
    var caps = tiers.map(function (t) { return isFinite(t.upTo) ? t.upTo : 50000000; });
    var max = caps[caps.length - 1] || 1;
    return tiers.map(function (t, i) {
      var w = Math.max(4, Math.min(100, (caps[i] / max) * 100));
      return '<i style="width:' + w + '%;background:' + tierColor(i) + '"></i>';
    }).join('');
  }

  function capWon(n) {
    if (!isFinite(n)) return '한도 없음';
    if (n >= 100000000 && n % 100000000 === 0) return E.comma(n / 100000000) + '억원';
    return E.fmtMan(n);
  }

  function tierText(p) {
    if (p.custom) return '금리를 직접 넣어 비교';
    if (p.promo) {
      return p.promo.tiers.map(function (t) {
        return (t.upTo === Infinity ? '그 초과' : capWon(t.upTo) + ' 이하') + ' ' + E.fmtPct(t.base);
      }).join(' · ') + ' → 3개월 뒤 ' + E.fmtPct(p.tiers[0].base);
    }
    var out = [];
    var prev = 0;
    (p.promo ? p.promo.tiers : p.tiers).forEach(function (t) {
      var r = t.base + (t.pref || 0);
      if (!isFinite(t.upTo) && out.length) return;
      var label = t.upTo === Infinity ? '그 초과' : capWon(t.upTo) + ' 이하';
      if (t.upTo === Infinity) label = '그 초과';
      out.push(label + ' ' + E.fmtPct(r));
      prev = t.upTo;
    });
    return out.slice(0, 4).join(' · ');
  }

  function renderProducts() {
    var box = $('product-list');
    if (!box) return;
    box.innerHTML = E.PRODUCTS.filter(function (p) { return !p.custom; }).map(function (p) {
      var capTxt = p.cap === Infinity ? '한도 없음' : p.capLabel + '까지';
      var other = '';
      if (p.group === 'ok') other = ' · OK저축은행 1인 1계좌';
      return '' +
        '<label class="prod" data-id="' + p.id + '">' +
        '  <input type="checkbox" value="' + p.id + '" checked aria-label="' + p.name + ' 포함">' +
        '  <span class="prod-main">' +
        '    <span class="prod-name">' + p.name + '</span>' +
        '    <span class="prod-bank">' + p.bank + '</span>' +
        '    <span class="prod-meta">' + tierText(p) + '<br>' + (p.promo ? '가입 후 3개월 이벤트 · ' : '') + p.kind + ' · 최고금리 ' + capTxt + other + '</span>' +
        '    <span class="tierbar">' + tierBars(p) + '</span>' +
        '  </span>' +
        '  <span class="prod-rate"><b>연 ' + E.fmtPct(p.bestRate) + '</b><span>' + capTxt + '</span></span>' +
        '</label>';
    }).join('');

    box.querySelectorAll('input[type="checkbox"]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var p = E.productById(cb.value);
        if (cb.checked && p && p.group) {
          // 같은 금융사 1인 1계좌 → 형제 상품은 자동 해제
          box.querySelectorAll('input[type="checkbox"]').forEach(function (other) {
            var q = E.productById(other.value);
            if (other !== cb && q && q.group === p.group) other.checked = false;
          });
        }
        update();
      });
    });
  }

  /* ── 우대조건 표 ─────────────────────────────────────── */
  function renderPrefTable() {
    var body = $('pref-rows');
    if (!body) return;
    body.innerHTML = E.PRODUCTS.filter(function (p) { return !p.custom; }).map(function (p) {
      var items = p.prefItems.length
        ? '<ul>' + p.prefItems.map(function (it) {
          return '<li>' + it[0] + ' <b>+' + E.fmtPct(it[1], 1).replace('%', '') + '%p</b></li>';
        }).join('') + '</ul>'
        : '<span class="fine">우대조건 없음</span>';
      var conds = '<ul>' + p.conditions.map(function (c) { return '<li>' + c + '</li>'; }).join('') + '</ul>';
      var src = p.sourceUrl
        ? '<a href="' + p.sourceUrl + '" target="_blank" rel="noopener nofollow">' + p.source + '</a>'
        : p.source;
      return '<tr>' +
        '<td class="who"><b>' + p.name + '</b><br><span class="fine">' + p.bank + '</span></td>' +
        '<td class="num" data-label="최고금리">' + E.fmtPct(p.bestRate) + '<br><span class="fine">' + (p.cap === Infinity ? '한도 없음' : p.capLabel + '까지') + '</span></td>' +
        '<td data-label="우대조건">' + items + '</td>' +
        '<td data-label="확인할 점">' + conds + '<span class="fine">출처: ' + src + '</span></td>' +
        '</tr>';
    }).join('');
  }

  /* ── 결과 렌더 ───────────────────────────────────────── */
  function render() {
    syncFromInputs();
    var res = E.calculate(state);
    lastResult = res;

    var n = res.split.allocations.length;
    if (!n) {
      setText('kpi-split-net', '0원');
      setText('split-tag', '상품을 골라 주세요');
      $('plan-rows').innerHTML = '<tr><td colspan="6">비교할 통장을 하나 이상 선택해 주세요.</td></tr>';
      return;
    }

    /* KPI */
    setText('kpi-split-net', won(res.split.net));
    setText('kpi-split-foot', '세전 ' + won(res.split.gross) + ' · 세금 ' + won(res.split.tax));
    if (res.bestSingle) {
      setText('kpi-single-net', won(res.bestSingle.net));
      setText('kpi-single-foot', res.bestSingle.name + ' 하나에 전액 · 실효 ' + pct(res.bestSingle.netEffRate));
    }
    setText('kpi-gain', (res.gainNetVsBestSingle > 0 ? '+' : '') + won(res.gainNetVsBestSingle));
    setText('kpi-gain-foot', res.gainNetVsBestSingle > 0
      ? '세전 기준 ' + won(res.gainVsBestSingle) + ' 차이'
      : '한 통장보다 손해는 없습니다');
    setText('kpi-monthly', won(res.split.monthlyNet));
    setText('kpi-monthly-foot', res.months + '개월 기준 월평균 · 세전 ' + won(res.split.monthlyGross));

    setText('split-tag', n + '개 통장 · 실효 ' + pct(res.split.netEffRate) + '(세후)');

    /* 쪼개기 표 */
    var rows = res.split.allocations.map(function (a) {
      var parts = a.parts.length > 1
        ? '<span class="rate-sub">' + a.parts.map(function (pt) {
          return E.fmtMan(pt.amount) + ' ' + E.fmtPct(pt.rate);
        }).join(' · ') + '</span>'
        : '';
      var rowNet = a.interest - E.taxOf(a.interest, res.taxRate);
      return '<tr>' +
        '<td class="ord-cell"><span class="ord">' + a.order + '</span></td>' +
        '<td class="who"><b>' + a.name + '</b><span>' + a.bank + (a.note ? ' · ' + a.note : '') + '</span></td>' +
        '<td class="num" data-label="넣을 금액">' + won(a.amount) + '</td>' +
        '<td class="num" data-label="적용금리">' + E.fmtPct(a.rate) + parts + '</td>' +
        '<td class="num" data-label="세전 이자">' + won(a.interest) + '</td>' +
        '<td class="num" data-label="세후 이자">' + won(rowNet) + '</td>' +
        '</tr>';
    }).join('');
    rows += '<tr class="total">' +
      '<td></td>' +
      '<td class="who"><b>합계</b><span>' + res.months + '개월</span></td>' +
      '<td class="num" data-label="넣을 금액">' + won(res.amount) + '</td>' +
      '<td class="num" data-label="적용금리">' + pct(res.split.effRate) + '<span class="rate-sub">세전 실효</span></td>' +
      '<td class="num" data-label="세전 이자">' + won(res.split.gross) + '</td>' +
      '<td class="num" data-label="세후 이자">' + won(res.split.net) + '</td>' +
      '</tr>';
    $('plan-rows').innerHTML = rows;

    document.querySelectorAll('.prod').forEach(function (el) {
      var cb = el.querySelector('input[type="checkbox"]');
      el.classList.toggle('on', !!(cb && cb.checked));
    });

    var note = [];
    if (res.gainNetVsBestSingle > 0) {
      note.push('한 통장에 전액 넣는 것(' + res.bestSingle.name + ' ' + won(res.bestSingle.net) + ')보다 <b>세후 ' +
        won(res.gainNetVsBestSingle) + '</b> 더 받습니다.');
    } else {
      note.push('지금 조건에서는 한 통장에 넣는 것과 차이가 없습니다.');
    }
    res.skippedByGroup.forEach(function (g) {
      note.push(g.bank + ' 상품은 1인 1계좌라 <b>' + g.name + '</b>은 배분에서 빠졌습니다.');
    });
    if (res.split.allocations.some(function (a) { return a.id === 'gj-wa'; })) {
      note.push('광주은행 매일이자Wa는 3개월 이벤트 금리를 기간에 나눠 평균한 값입니다.');
    }
    if (res.amount > RateProtection()) {
      note.push('한 금융사에 1억원을 넘기면 예금자보호 한도(1억원)를 넘습니다.');
    }
    $('plan-note').innerHTML = note.join(' ');

    /* 비교 바 */
    var bars = [
      { key: 'split', label: '쪼개기(' + n + '개)', value: res.split.net },
      { key: 'single', label: '한 통장 최고', value: res.bestSingle ? res.bestSingle.net : 0 },
      { key: 'dep', label: '정기예금 ' + pct(res.deposit.rate), value: res.deposit.net },
      { key: 'sav', label: '적금 ' + pct(res.saving.rate), value: res.saving.net }
    ];
    var max = Math.max.apply(null, bars.map(function (b) { return b.value; })) || 1;
    $('bars').innerHTML = bars.map(function (b) {
      var w = Math.max(2, (b.value / max) * 100);
      return '<div class="bar-row ' + b.key + '">' +
        '<span>' + b.label + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + w + '%"></span></span>' +
        '<b>' + won(b.value) + '</b></div>';
    }).join('');

    setText('tot-gross', won(res.split.gross));
    setText('tot-tax', won(res.split.tax));
    setText('tot-eff', pct(res.split.netEffRate));
    setText('tot-year', won(res.months ? res.split.net * 12 / res.months : 0));

    /* 단일 상품 표 */
    $('single-rows').innerHTML = res.singles.map(function (s) {
      var best = res.bestSingle && s.id === res.bestSingle.id;
      return '<tr' + (best ? ' class="total"' : '') + '>' +
        '<td class="who"><b>' + s.name + (best ? ' ★' : '') + '</b><span>' + s.bank + ' · ' + (s.cap === Infinity ? '한도 없음' : s.capLabel + '까지') + '</span></td>' +
        '<td class="num" data-label="최고금리">' + E.fmtPct(s.bestRate) + '</td>' +
        '<td class="num" data-label="세전 이자">' + won(s.interest) + '</td>' +
        '<td class="num" data-label="세후 이자">' + won(s.net) + '</td>' +
        '<td class="num" data-label="실효금리">' + pct(s.effRate) + '</td>' +
        '</tr>';
    }).join('');

    /* 예금·적금 */
    setText('dep-gross', won(res.deposit.gross));
    setText('dep-net', won(res.deposit.net));
    setText('dep-eff', pct(res.deposit.effRate));
    setText('sav-principal', won(res.saving.principal));
    setText('sav-gross', won(res.saving.gross));
    setText('sav-net', won(res.saving.net));

    var shareBtn = $('btn-share');
    if (shareBtn && navigator.share && navigator.canShare) {
      try {
        var f = new File([new Blob([new Uint8Array(1)])], 'x.png', { type: 'image/png' });
        if (navigator.canShare({ files: [f] })) shareBtn.hidden = false;
      } catch (e) { /* 파일 공유 미지원 */ }
    }

    drawCard(res);
    updateUrl(res);
  }

  function RateProtection() { return E.RULES.depositProtection; }

  /* ── URL ──────────────────────────────────────────────── */
  function updateUrl() {
    try {
      var q = E.encode(state);
      history.replaceState(null, '', location.pathname + q);
    } catch (e) { /* file:// 등 */ }
  }

  function loadFromUrl() {
    var p = E.decode(location.search);
    if (p.amount) state.amount = p.amount;
    if (p.months) state.months = p.months;
    if (p.taxMode) state.taxMode = p.taxMode;
    if (typeof p.taxRate === 'number') state.taxRate = p.taxRate;
    if (typeof p.usePref === 'boolean') state.usePref = p.usePref;
    if (typeof p.youth === 'boolean') state.youth = p.youth;
    if (p.excluded) state.excluded = p.excluded;
    if (typeof p.includeCustom === 'boolean') state.includeCustom = p.includeCustom;
    if (p.custom) Object.assign(state.custom, p.custom);
  }

  /* ── 결과 카드 (Canvas PNG) ───────────────────────────── */
  var cardDrawn = null;

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawCard(res) {
    var cv = $('card-canvas');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d');
    var W = cv.width, H = cv.height;

    ctx.clearRect(0, 0, W, H);
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fdf8ef');
    bg.addColorStop(1, '#f6ecdb');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#b45309';
    roundRect(ctx, 64, 68, 56, 56, 16);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('₩', 92, 106);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8a4b0f';
    ctx.font = '800 34px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText('금리플랜', 138, 108);
    ctx.fillStyle = '#8b7a64';
    ctx.font = '500 24px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('RATEPLAN', W - 64, 104);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#1f2328';
    ctx.font = '800 52px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText('파킹통장 쪼개기 결과', 64, 210);

    ctx.fillStyle = '#6b7280';
    ctx.font = '500 30px "Pretendard","Apple SD Gothic Neo",sans-serif';
    var headline = E.fmtMan(res.amount) + ' · ' + res.months + '개월 · ' +
      (res.taxMode === 'exempt' ? '비과세' : res.taxMode === 'preferred' ? '세금우대 9.5%' :
        res.taxMode === 'custom' ? '세율 ' + pct(res.taxRate) : '일반과세 15.4%') +
      (res.usePref ? ' · 우대 포함' : ' · 기본금리');
    ctx.fillText(headline, 64, 262);

    /* 큰 숫자 카드 */
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, 64, 304, W - 128, 300, 28);
    ctx.fill();
    ctx.strokeStyle = '#ecdcc4';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#8a5a1f';
    ctx.font = '700 28px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText('쪼개기 배분 세후 이자', 104, 366);

    ctx.fillStyle = '#8a4b0f';
    ctx.font = '900 86px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText(won(res.split.net), 104, 466);

    ctx.fillStyle = '#6b7280';
    ctx.font = '600 28px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText('세전 ' + won(res.split.gross) + '  ·  세금 ' + won(res.split.tax) +
      '  ·  실효 ' + pct(res.split.netEffRate), 104, 516);
    ctx.fillText('월 평균 ' + won(res.split.monthlyNet), 104, 560);

    /* 비교 */
    var y = 664;
    ctx.fillStyle = '#1f2328';
    ctx.font = '800 30px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText('한 통장에 전액 넣으면', 64, y);

    ctx.font = '500 28px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillStyle = '#4b5563';
    var singleName = res.bestSingle ? res.bestSingle.bank + ' ' + res.bestSingle.name : '-';
    var singleNet = res.bestSingle ? res.bestSingle.net : 0;
    ctx.fillText(singleName, 64, y + 44);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1f2328';
    ctx.font = '700 30px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText(won(singleNet), W - 64, y + 44);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#0f766e';
    ctx.font = '800 34px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText('쪼개면 +' + won(res.gainNetVsBestSingle) + ' 더', 64, y + 104);
    var pw = res.split.net + singleNet;
    if (pw > 0) {
      var barY = y + 128;
      var barW = W - 128;
      ctx.fillStyle = '#e7dfd2';
      roundRect(ctx, 64, barY, barW, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#0f766e';
      roundRect(ctx, 64, barY, Math.max(12, barW * (res.split.net / pw)), 18, 9);
      ctx.fill();
    }

    /* 배분 목록 */
    ctx.fillStyle = '#1f2328';
    ctx.font = '800 30px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText('어디에 얼마씩', 64, 880);

    var top = res.split.allocations.slice(0, 4);
    var rowY = 926;
    top.forEach(function (a, i) {
      ctx.fillStyle = '#f3ede2';
      roundRect(ctx, 64, rowY - 32, W - 128, 62, 14);
      ctx.fill();

      ctx.fillStyle = '#8a4b0f';
      ctx.font = '800 24px "Pretendard","Apple SD Gothic Neo",sans-serif';
      ctx.fillText(String(i + 1), 88, rowY + 6);

      ctx.fillStyle = '#1f2328';
      ctx.font = '700 26px "Pretendard","Apple SD Gothic Neo",sans-serif';
      var nm = a.bank + ' ' + a.name;
      if (nm.length > 17) nm = nm.slice(0, 17) + '…';
      ctx.fillText(nm, 122, rowY + 6);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#8a4b0f';
      ctx.fillText(E.fmtPct(a.rate), W - 88, rowY + 6);
      ctx.fillStyle = '#4b5563';
      ctx.font = '600 24px "Pretendard","Apple SD Gothic Neo",sans-serif';
      ctx.fillText(E.fmtMan(a.amount), W - 190, rowY + 6);
      ctx.textAlign = 'left';

      rowY += 74;
    });

    if (res.split.allocations.length > 4) {
      ctx.fillStyle = '#6b7280';
      ctx.font = '500 24px "Pretendard","Apple SD Gothic Neo",sans-serif';
      ctx.fillText('외 ' + (res.split.allocations.length - 4) + '개 통장', 122, rowY - 12);
    }

    /* 푸터 */
    ctx.strokeStyle = '#e0d4c1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(64, H - 150);
    ctx.lineTo(W - 64, H - 150);
    ctx.stroke();

    ctx.fillStyle = '#6b7280';
    ctx.font = '500 24px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText(E.fmtAsOf('dot') + ' 금리 기준 · 단리·월할 계산', 64, H - 100);
    ctx.fillStyle = '#8a4b0f';
    ctx.font = '700 24px "Pretendard","Apple SD Gothic Neo",sans-serif';
    ctx.fillText('jkjh4214-art.github.io/parking-compare', 64, H - 62);

    cardDrawn = true;
  }

  /* ── 공유 동작 ────────────────────────────────────────── */
  function flash(msg) {
    var el = $('share-msg');
    if (!el) return;
    el.textContent = msg;
    el.style.color = 'var(--accent-deep)';
    clearTimeout(flash._t);
    flash._t = setTimeout(function () {
      el.style.color = '';
      el.textContent = '이미지는 휴대폰 갤러리·PC 다운로드 폴더에 저장됩니다. 공유 링크에는 금액·기간·세율 같은 숫자만 담기고 이름이나 계좌번호는 담기지 않습니다.';
    }, 4000);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        resolve();
      } catch (e) { reject(e); }
    });
  }

  function fileName() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return '금리플랜-' + E.comma(Math.round((lastResult ? lastResult.amount : 0) / MAN)) + '만원-' +
      d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '.png';
  }

  function bind() {
    /* 금액 */
    $('amount').addEventListener('input', function () {
      var d = digitsOnly(this.value).slice(0, 10);
      this.value = d ? E.comma(Number(d)) : '';
      update();
    });
    $('amount').addEventListener('blur', function () {
      if (!digitsOnly(this.value)) this.value = '0';
      update();
    });
    document.querySelectorAll('.quick button').forEach(function (b) {
      b.addEventListener('click', function () {
        $('amount').value = E.comma(Number(b.getAttribute('data-amt')));
        document.querySelectorAll('.quick button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        update();
      });
    });

    /* 기간 */
    document.querySelectorAll('#months-chips button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.months = Number(b.getAttribute('data-m'));
        document.querySelectorAll('#months-chips button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        update();
      });
    });

    /* 과세 */
    $('tax').addEventListener('change', function () {
      $('tax-custom-wrap').classList.toggle('hidden', this.value !== 'custom');
      update();
    });
    ['tax-rate', 'pref', 'youth', 'custom-on', 'custom-rate', 'dep-rate', 'sav-monthly', 'sav-rate']
      .forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener('input', update);
        if (el) el.addEventListener('change', update);
      });

    /* 공유 */
    $('btn-card').addEventListener('click', function () {
      var cv = $('card-canvas');
      if (!cv || !cv.toBlob) return;
      cv.toBlob(function (blob) {
        if (!blob) return;
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = fileName();
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        flash('결과 카드를 저장했습니다. (' + fileName() + ')');
      }, 'image/png');
    });

    $('btn-copy').addEventListener('click', function () {
      if (!lastResult) return;
      copyText(E.summaryText(lastResult))
        .then(function () { flash('요약을 복사했습니다. 메시지에 붙여 넣으세요.'); })
        .catch(function () { flash('복사가 막혔습니다. 화면의 숫자를 직접 옮겨 주세요.'); });
    });

    $('btn-link').addEventListener('click', function () {
      var url = location.origin + location.pathname + E.encode(state);
      copyText(url)
        .then(function () { flash('조건 링크를 복사했습니다.'); })
        .catch(function () { flash('링크 복사가 막혔습니다. 주소창의 주소를 복사해 주세요.'); });
    });

    $('btn-share').addEventListener('click', function () {
      var cv = $('card-canvas');
      if (!cv || !cv.toBlob) return;
      cv.toBlob(function (blob) {
        if (!blob) return;
        var file = new File([blob], fileName(), { type: 'image/png' });
        var data = {
          files: [file],
          title: '금리플랜 — 파킹통장 쪼개기 결과',
          text: lastResult ? E.summaryText(lastResult) : '금리플랜'
        };
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share(data).catch(function () {});
        }
      }, 'image/png');
    });
  }

  /* ── 기준일 표시 (rates.json 연동) ──────────────────── */
  function updateAsOfLabels() {
    var ko = E.fmtAsOf('ko');
    document.querySelectorAll('[data-asof]').forEach(function (el) {
      el.textContent = E.fmtAsOf(el.getAttribute('data-asof') || 'ko');
    });
    /* 메타 설명·공유 미리보기에 적힌 날짜도 같은 기준일로 맞춘다 */
    var meta = document.querySelector('meta[name="description"]');
    if (meta) {
      var c = meta.getAttribute('content') || '';
      meta.setAttribute('content', c.replace(/\d{4}년 \d{1,2}월 \d{1,2}일/g, ko));
    }
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) {
      ogDesc.setAttribute('content', (ogDesc.getAttribute('content') || '').replace(/\d{4}년 \d{1,2}월 \d{1,2}일/g, ko));
    }
    var badge = document.querySelector('.asof');
    if (badge && E.RULES.ratesGeneratedAt) {
      badge.setAttribute('title', '금리 수집기(planlab-rates) 마지막 수집 ' + E.RULES.ratesGeneratedAt);
    }
  }

  /* ── rates.json 읽기 ────────────────────────────────
     수집본이 있으면 내장 프리셋을 그 값으로 바꾸고 다시 그린다.
     없거나 깨져 있으면 내장 기준값 그대로 동작한다(계산은 멈추지 않음). */
  function loadRates() {
    if (typeof fetch !== 'function') return;
    var url = 'rates.json?ts=' + Date.now();
    fetch(url, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        syncFromInputs();            /* 지금 화면의 선택을 잃지 않게 먼저 state 로 */
        var report = E.applyRates(data);
        if (!report.ok) return;
        renderProducts();
        renderPrefTable();
        syncInputs();               /* state 의 선택을 새 체크박스로 되살린다 */
        updateAsOfLabels();
        render();
        if (window.console && console.info) {
          console.info('[금리플랜] rates.json 반영 ' + report.asOf + ' · ' + report.applied.length + '종',
            report.skipped.length ? '건너뜀: ' + report.skipped.join(', ') : '');
        }
      })
      .catch(function (err) {
        if (window.console && console.info) console.info('[금리플랜] rates.json 을 읽지 못해 내장 기준값으로 계산합니다.', err && err.message);
      });
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function update() {
    render();
  }

  function init() {
    loadFromUrl();
    renderProducts();
    renderPrefTable();
    syncInputs();
    /* 기간 칩 상태 */
    document.querySelectorAll('#months-chips button').forEach(function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-m')) === state.months);
    });
    document.querySelectorAll('.quick button').forEach(function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-amt')) * MAN === state.amount);
    });
    $('tax-custom-wrap').classList.toggle('hidden', state.taxMode !== 'custom');
    if ($('custom-on').checked) { /* noop */ }
    bind();
    updateAsOfLabels();
    render();
    loadRates();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
