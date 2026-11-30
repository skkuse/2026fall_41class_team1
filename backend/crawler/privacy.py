"""개인정보 검사. 수집한 값을 파일로 저장하기 직전에 부른다. (홈페이지·GLS 수집 공용)

이메일, 전화번호, 학번(20으로 시작하는 10자리 숫자) 모양이 하나라도 있으면
저장하지 않고 멈추는 데 쓴다. 찾은 값 자체는 화면에 보여 주지 않는다.
"""
from __future__ import annotations

import re

PRIVACY_PATTERNS = {
    "이메일": re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"),
    "전화번호": re.compile(r"\b0\d{1,2}-\d{3,4}-\d{4}\b"),
    "전화번호(국제)": re.compile(r"\+82[\s.-]?\(?0?\d{1,2}\)?[\s.-]?\d{3,4}[\s.-]?\d{4}"),
    "학번(10자리)": re.compile(r"\b20\d{8}\b"),
}


def privacy_check(rows, code_col: str = "course_code", name_col: str = "name") -> list[str]:
    """개인정보로 보이는 칸의 위치만 돌려준다. 예: 'SWE3054 AI캡스톤디자인 [note] 이메일 모양 발견'."""
    hits = []
    for r in rows:
        for col, v in r.items():
            for label, pat in PRIVACY_PATTERNS.items():
                if v and pat.search(str(v)):
                    hits.append(f"{r.get(code_col, '')} {r.get(name_col, '')} [{col}] {label} 모양 발견")
    return hits
