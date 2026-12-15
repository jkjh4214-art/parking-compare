#!/usr/bin/env python3
"""engine.js + rates.json 회귀 검사 (dukpy = 실제 JS 엔진, 의존성 없음).

    python3 tools/run-tests-dukpy.py

tests/engine.test.js 를 engine.js 뒤에 이어 붙여 한 번에 돌리고, rates.json 은
`var __RATES_JSON__ = …;` 로 주입한다(파일을 읽는 JS API 가 없는 엔진이라서).
"""
import json
import os
import sys

import dukpy

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE = os.path.join(BASE, "engine.js")
TESTS = os.path.join(BASE, "tests", "engine.test.js")
RATES = os.path.join(BASE, "rates.json")

engine = open(ENGINE, encoding="utf-8").read()
tests = open(TESTS, encoding="utf-8").read()
rates = json.load(open(RATES, encoding="utf-8"))

inject = "var __RATES_JSON__ = %s;\n" % json.dumps(rates, ensure_ascii=False)
try:
    raw = dukpy.evaljs(engine + "\n" + inject + tests)
except Exception as exc:  # noqa: BLE001
    print("FAIL: JS 실행 오류 ->", exc)
    sys.exit(2)

results = json.loads(raw)
fails = [r for r in results if not r["ok"]]
for r in fails:
    print("FAIL | %s\n       실제: %s\n       기대: %s" % (
        r["name"],
        json.dumps(r["actual"], ensure_ascii=False),
        json.dumps(r["expected"], ensure_ascii=False)))
print("%d개 검사 · 통과 %d · 실패 %d" % (len(results), len(results) - len(fails), len(fails)))
sys.exit(1 if fails else 0)
