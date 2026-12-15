#!/usr/bin/env python3
"""rates.json 기준일을 정적 문구에 다시 써 넣는다 (배포 직전 1회).

    python3 tools/sync-rates.py [rates.json 경로]
      기본값: 이 저장소 루트의 rates.json

바꾸는 곳
  · index.html  — data-asof span, "YYYY년 M월 D일 금리 기준/각 금융사/공시" 문구, 스크립트 ?v= 캐시 버전
  · engine.js   — RULES.version / RULES.asOf / RULES.basis, 머리 주석의 기준일, 프리셋 확인일

날짜가 아니라 법령·제도 기준일(예: "2026년 1월 1일 가입분부터")은 건드리지 않는다.
문구가 사라져 찾지 못하면 0건으로 끝내지 않고 실패로 끝내, 조용히 지나치지 않게 한다.
"""
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RATES = sys.argv[1] if len(sys.argv) > 1 else os.path.join(BASE, "rates.json")
INDEX = os.path.join(BASE, "index.html")
ENGINE = os.path.join(BASE, "engine.js")


def forms(as_of):
    y, m, d = as_of.split("-")
    return {
        "iso": "%s-%s-%s" % (y, m, d),
        "dot": "%s.%s.%s" % (y, m, d),
        "compact": "%s%s%s" % (y, m, d),
        "ko": "%s년 %d월 %d일" % (y, int(m), int(d)),
    }


def main():
    data = json.load(open(RATES, encoding="utf-8"))
    as_of = data.get("asOf", "")
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", as_of):
        sys.exit("FAIL: rates.json asOf 가 이상합니다: %r" % as_of)
    f = forms(as_of)
    basis = data.get("basis") or "%s 각 금융사 상품안내 확인" % as_of
    counts = []

    # ── index.html ──────────────────────────────────────────────
    html = open(INDEX, encoding="utf-8").read()
    n = 0

    def sub_span(m):
        nonlocal n
        n += 1
        return '%s%s' % (m.group(1), f[m.group(2)])

    html = re.sub(r'(data-asof="(ko|dot|iso|compact)">)[^<]*(?=<)', sub_span, html)
    counts.append(("index.html data-asof span", n))

    n = 0

    def sub_text(m):
        nonlocal n
        n += 1
        return f["ko"] + m.group(1)

    html = re.sub(r"\d{4}년 \d{1,2}월 \d{1,2}일( (?:금리 기준|금리로 계산|각 금융사|공시))", sub_text, html)
    counts.append(("index.html 날짜 문구", n))

    version = {"matched": 0, "changed": 0}

    def sub_ver(m):
        version["matched"] += 1
        v = m.group(2)
        if v[:8] == f["compact"]:
            return m.group(0)          # 이미 같은 날짜 — 바이트 그대로 둔다
        version["changed"] += 1
        return '%s?v=%sb' % (m.group(1), f["compact"])

    html = re.sub(r'(src="(?:engine|app)\.js)\?v=([0-9a-z]+)', sub_ver, html)
    counts.append(("index.html 스크립트 캐시 버전", version["matched"], version["changed"]))
    open(INDEX, "w", encoding="utf-8").write(html)

    # ── engine.js ───────────────────────────────────────────────
    eng = open(ENGINE, encoding="utf-8").read()
    n = 0

    def each(pattern, repl):
        nonlocal eng, n
        eng, k = re.subn(pattern, repl, eng)
        n += k

    each(r"version: '[^']*',", "version: '%s'," % f["dot"])
    each(r"asOf: '[^']*',", "asOf: '%s'," % f["iso"])
    each(r"basis: '[^']*',", "basis: '%s'," % basis.replace("'", "\\'"))
    each(r"기준일: \d{4}-\d{2}-\d{2}", "기준일: %s" % f["iso"])
    each(r"상품 프리셋 \(\d{4}-\d{2}-\d{2} 확인\)", "상품 프리셋 (%s 확인)" % f["iso"])
    counts.append(("engine.js 기준일", n))
    open(ENGINE, "w", encoding="utf-8").write(eng)

    print("rates.json asOf = %s (%s)" % (as_of, data.get("generatedAt", "-")))
    missing = []
    for row in counts:
        label, matched = row[0], row[1]
        changed = row[2] if len(row) > 2 else matched
        print("  %-28s 찾음 %d곳 · 바꿈 %d곳" % (label, matched, changed))
        if matched == 0:
            missing.append(label)
    if missing:
        sys.exit("FAIL: 찾지 못한 항목이 있습니다 — 문구가 바뀌었는지 확인하세요: %s" % ", ".join(missing))
    print("OK")


if __name__ == "__main__":
    main()
