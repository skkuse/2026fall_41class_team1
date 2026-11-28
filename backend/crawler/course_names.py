"""과목명 비교 규칙. 로드맵 과목명과 학과 홈페이지 과목명을 맞출 때 쓴다."""
from __future__ import annotations

import re

# 로드맵과 교육과정 표가 같은 과목을 다르게 적는 경우 (2026-11-24 실제 비교에서 확인)
SPELLING = [
    ("네트웍", "네트워크"),   # 교육과정 표 '컴퓨터네트웍개론' = 로드맵 '컴퓨터네트워크개론'
    ("sw", "소프트웨어"),     # 로드맵 '오픈소스SW실습' = 교육과정 표 '오픈소스소프트웨어실습'
]


def name_key(name: str) -> str:
    """과목명 비교용 키: 공백·가운데점·괄호 내용 제거, Ⅰ/Ⅱ → 1/2, 표기 차이 통일."""
    s = (name or "").replace("Ⅰ", "1").replace("Ⅱ", "2").replace("Ⅲ", "3")
    s = re.sub(r"\(.*?\)|\[.*?\]", "", s)
    s = re.sub(r"[\s·・\.\-_/]", "", s).lower()
    for a, b in SPELLING:
        s = s.replace(a, b)
    return s
