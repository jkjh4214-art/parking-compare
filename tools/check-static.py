#!/usr/bin/env python3
"""금리플랜 정적 검사 — 기준일 하드코딩·메타 태그·JS 문법·rates.json 일관성.

    python3 tools/check-static.py

배포 전에 돌려서 ① 날짜가 rates.json asOf 와 어긋난 곳 ② 빠진 SEO 메타
③ 문법이 깨진 JS ④ 수집본과 내장 기준값의 불일치를 잡는다.
"""
import json
import os
import re
import sys

import dukpy

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
errors = []
notes = []


def read(name):
    return open(os.path.join(BASE, name), encoding="utf-8").read()


def check(cond, msg):
    if not cond:
        errors.append(msg)


rates = json.load(open(os.path.join(BASE, "rates.json"), encoding="utf-8"))
as_of = rates.get("asOf", "")
m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", as_of)
if not m:
    sys.exit("FAIL: rates.json asOf 가 YYYY-MM-DD 가 아닙니다: %r" % as_of)
F = {
    "iso": as_of,
    "dot": "%s.%s.%s" % (m.group(1), m.group(2), m.group(3)),
    "compact": m.group(1) + m.group(2) + m.group(3),
    "ko": "%s년 %d월 %d일" % (m.group(1), int(m.group(2)), int(m.group(3))),
}

html = read("index.html")
engine = read("engine.js")
app = read("app.js")

# ── 1. 날짜 ────────────────────────────────────────────────────
for got in re.findall(r"(\d{4}년 \d{1,2}월 \d{1,2}일) (?:금리 기준|금리로 계산|각 금융사|공시)", html):
    check(got == F["ko"], "index.html 금리 기준 날짜가 rates.json 과 다름: %s (기대 %s)" % (got, F["ko"]))
for got in re.findall(r"(\d{4}\.\d{2}\.\d{2}) 금리 기준", html):
    check(got == F["dot"], "index.html 배지 날짜가 다름: %s (기대 %s)" % (got, F["dot"]))
for got in re.findall(r"(\d{4}년 \d{1,2}월 \d{1,2}일)", html):
    pass  # 법령·제도 기준일은 자유 — 금리 문구만 위에서 본다

for kind, spans in re.findall(r'data-asof="(ko|dot|iso|compact)">([^<]*)<', html):
    check(spans == F[kind], "data-asof=%s 값이 다름: %s (기대 %s)" % (kind, spans, F[kind]))
check(html.count('data-asof=') >= 5, "data-asof span 이 5곳보다 적음: %d" % html.count("data-asof="))

check(("asOf: '%s'" % F["iso"]) in engine, "engine.js RULES.asOf 가 rates.json 과 다름")
check(("version: '%s'" % F["dot"]) in engine, "engine.js RULES.version 이 rates.json 과 다름")
check("기준일: %s" % F["iso"] in engine, "engine.js 머리 주석 기준일이 다름")
check("상품 프리셋 (%s 확인)" % F["iso"] in engine, "engine.js 프리셋 확인일이 다름")
check("2026.12.13" not in html, "index.html 에 옛 날짜(2026.12.13)가 남아 있음")
check("12월 13일" not in html, "index.html 에 옛 날짜(12월 13일)가 남아 있음")
check("12월 13일" not in engine and "2026-12-13" not in engine, "engine.js 에 옛 날짜가 남아 있음")
for got in re.findall(r"(\d{8})b\.js|(?:\?v=)(\d{8})b", html):
    pass
for v in re.findall(r'(?:engine|app)\.js\?v=(\d{8})', html):
    check(v == F["compact"], "스크립트 캐시 버전이 기준일과 다름: %s (기대 %s)" % (v, F["compact"]))

# ── 2. SEO 메타 ────────────────────────────────────────────────
head = html.split("</head>")[0]
title = re.search(r"<title>(.*?)</title>", head, re.S)
desc = re.search(r'<meta name="description" content="(.*?)">', head, re.S)
check(title is not None, "title 없음")
check(desc is not None, "description 없음")
if title:
    check(len(title.group(1)) <= 45, "title 이 너무 김(%d자)" % len(title.group(1)))
if desc:
    # 검색 스니펫 표시 한도(구글 약 155~160자)를 넘지 않는지만 본다.
    # 문구를 80자 안으로 줄이는 것은 노출 문구가 바뀌는 일이라 사용자 승인 뒤에 한다(SEO 점검 §5-D).
    check(len(desc.group(1)) <= 160, "description 이 검색 스니펫 한도를 넘음(%d자)" % len(desc.group(1)))
    if len(desc.group(1)) > 80:
        notes.append("참고: description %d자 — 80자 안으로 줄이는 안은 사용자 승인 대기" % len(desc.group(1)))
for tag, pat in [
    ("canonical", r'<link rel="canonical" href="https://jkjh4214-art\.github\.io/parking-compare/">'),
    ("og:url", r'<meta property="og:url" content="https://jkjh4214-art\.github\.io/parking-compare/">'),
    ("og:image", r'<meta property="og:image" content="https://jkjh4214-art\.github\.io/parking-compare/og-cover\.png">'),
    ("og:site_name", r'<meta property="og:site_name" content="[^"]+">'),
    ("robots", r'<meta name="robots" content="index,follow,max-image-preview:large">'),
]:
    check(re.search(pat, head) is not None, "메타 태그 없음: " + tag)
check('"@type": "WebApplication"' in html, "JSON-LD WebApplication 없음")
check("og:image:width" in head and "1200" in head, "og:image 크기 표기 없음")

# ── 3. JS 문법 (dukpy 로 함수 본문만 파싱) ─────────────────────
for name, src in [("engine.js", engine), ("app.js", app)]:
    try:
        dukpy.evaljs("var __syntaxCheck = function () {\n" + src + "\n};")
    except Exception as exc:  # noqa: BLE001
        errors.append("%s 문법 오류: %s" % (name, exc))

# ── 4. rates 연동 배선 ─────────────────────────────────────────
check("function applyRates(" in engine, "engine.js 에 applyRates 없음")
check("applyRates: applyRates" in engine, "engine.js 가 applyRates 를 내보내지 않음")
check("fmtAsOf: fmtAsOf" in engine, "engine.js 가 fmtAsOf 를 내보내지 않음")
check("E.applyRates(data)" in app, "app.js 가 applyRates 를 부르지 않음")
check("rates.json?ts=" in app, "app.js 가 rates.json 을 읽지 않음")
check("data-asof" in app, "app.js 가 data-asof 표시를 갱신하지 않음")

# ── 5. rates.json 자체 점검 ────────────────────────────────────
check(rates.get("schema") == "planlab-rates/1", "rates.json schema 불일치")
prods = rates.get("products") or []
check(len(prods) == 5, "rates.json 상품이 5종이 아님: %d" % len(prods))
for p in prods:
    check(p.get("status") in ("ok", "ok_warn", "stale"), "%s status 값 이상: %r" % (p.get("id"), p.get("status")))
    if p.get("status") == "stale":
        notes.append("주의: %s 는 수집 실패로 직전값(stale)" % p.get("id"))
check((rates.get("counts") or {}).get("total") == len(prods), "rates.json counts.total 불일치")

print("rates.json asOf=%s · 상품 %d종" % (as_of, len(prods)))
for n in notes:
    print("  " + n)
if errors:
    print("\n실패 %d건" % len(errors))
    for e in errors:
        print("  - " + e)
    sys.exit(1)
print("정적 검사 통과")
