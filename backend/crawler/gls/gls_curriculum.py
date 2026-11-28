"""GLS(정보광장) 교육과정 표에서 학수번호·학점 같은 과목 정보만 가져오는 도구. (사람이 직접 로그인)

예전의 gls_capture.py(화면 저장) + normalize.py(정리)를 하나로 합쳤다.
중간 파일(raw/)을 만들지 않아서, 실행이 끝나면 공개 과목 정보가 담긴 결과 파일만 남는다.

안전 규칙
- 로그인과 메뉴 이동은 사람이 직접 한다. 비밀번호는 코드에도, 파일에도, .env 에도 없다.
- 쿠키·로그인 상태를 저장하지 않는 임시 브라우저를 쓴다. 창을 닫으면 로그인 상태도 사라진다.
- Enter 를 누른 순간, 머리글에 '학수번호'와 '교과목명'이 함께 있는 표만 읽는다.
  다른 표(이름·학번이 보이는 영역, 다른 탭 등)는 브라우저 밖으로 꺼내지 않는다.
- 그 표에서도 아래 KEEP_HEADERS 에 있는 칸만 꺼낸다.
- 클릭, 입력, 메뉴 이동은 하지 않는다. 읽기만 한다.
- 화면 HTML, 캡처, 페이지 주소, 원본 표는 저장하지 않는다.
- 저장 직전에 개인정보(이메일·전화번호·학번 모양) 검사를 하고, 하나라도 있으면 아무것도 저장하지 않는다.
- 터미널에는 개수만 보여 준다.
- 다 쓰면 정보광장에서 로그아웃한다 (사람이 직접).

자동·주기 실행용이 아니다. 필요할 때(교육과정이 바뀌었을 때) 사람이 한 번 돌린다.

사용법 (backend/crawler/gls 폴더에서, venv 를 켠 상태로)
    python gls_curriculum.py

결과 (out/ 폴더, .gitignore 에 들어 있어 커밋되지 않음)
    out/gls_courses.csv          GLS 교육과정 표의 과목 (학수번호, 과목명, 학점, 영역구분 등)
    out/gls_roadmap_merged.csv   로드맵 76과목(seed)에 GLS 학수번호·학점을 이름으로 맞춘 결과
    out/gls_report.txt           맞춘 개수, 못 맞춘 과목, 헷갈리는 과목
"""
from __future__ import annotations

import argparse
import csv
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))   # backend/crawler/ 의 공용 파일
from course_names import name_key  # noqa: E402
from privacy import privacy_check  # noqa: E402

DEFAULT_URL = "https://kingoinfo.skku.edu"
OUT_DIR = HERE / "out"
SEED = HERE.parents[1] / "db" / "seed_courses_2026.csv"

# 꺼낼 칸 (정보광장 '학사과정-교육과정' 화면, 2026-11-24 확인)
# 번호 | 학수번호 | 이수구분 | 교과목명 | 배정학점 | 영역구분 | 이수학년 | 과목구분
# '번호'는 화면 순서일 뿐이라 꺼내지 않는다.
KEEP_HEADERS = {
    "학수번호": "course_code",
    "교과목명": "name",
    "배정학점": "credits",
    "영역구분": "category",   # 전공심화 / 전공코어 / 실험실습 …
    "이수구분": "track",      # 전공 / 교양
    "이수학년": "years",      # 예: 3-4
    "과목구분": "level",      # 학부전공과목(고학년용), 학사/석사 …
}
GLS_COLUMNS = ["course_code", "name", "name_en", "credits", "category", "track", "years", "level"]

SEED_COLUMNS = ["roadmap_version", "name", "category", "course_code", "name_en", "credits", "gls_years",
                "roadmap_year", "roadmap_term", "field_main", "modifier", "input_method", "source",
                "collected_at", "note"]

# 브라우저 안에서 실행되는 스크립트.
# 머리글에 학수번호·교과목명이 모두 있는 표만 찾고, KEEP_HEADERS 칸만 골라서 돌려준다.
# 조건에 맞지 않는 표의 내용은 파이썬으로 넘어오지 않는다.
EXTRACT_JS = r"""
(keep) => {
  const clean = s => (s || '').split(/\n+/).map(x => x.replace(/\s+/g, ' ').trim())
                              .filter(Boolean).join(' / ');
  const key = s => (s || '').replace(/\s+/g, '');
  const tables = [];

  // 1) 정보광장(넥사크로) 그리드: id 가 "...grd.body.gridrow_3.cell_3_2" 같은 div
  const re = /^(.*)\.(head|body)\.gridrow_(-?\d+)\.cell_(-?\d+)_(\d+)(?:[.:].*)?$/;
  const grids = {};
  document.querySelectorAll('[id*="gridrow_"][id*="cell_"]').forEach(el => {
    const m = el.id.match(re);
    if (!m) return;
    const [, gid, part, r, , c] = m;
    const g = grids[gid] = grids[gid] || {head: {}, body: {}};
    const row = g[part][r] = g[part][r] || {};
    if (row[c] === undefined || row[c] === '') row[c] = clean(el.innerText);
  });
  Object.values(grids).forEach(g => {
    const toRows = part => Object.keys(part).map(Number).sort((a, b) => a - b).map(r => {
      const cells = part[r];
      const n = Math.max(...Object.keys(cells).map(Number)) + 1;
      return Array.from({length: n}, (_, c) => cells[c] || '');
    });
    tables.push([...toRows(g.head), ...toRows(g.body)]);
  });
  // 2) 일반 <table>
  document.querySelectorAll('table').forEach(t => {
    tables.push([...t.rows].map(r => [...r.cells].map(c => clean(c.innerText))));
  });

  const out = [];
  tables.forEach(rows => {
    const h = rows.slice(0, 5).findIndex(r => {
      const ks = r.map(key);
      return ks.includes('학수번호') && ks.includes('교과목명');
    });
    if (h < 0) return;                               // 교육과정 표가 아니면 버린다
    const cols = rows[h].map(key);
    const pick = cols.map((c, i) => [c, i]).filter(([c]) => c in keep);
    out.push(rows.slice(h + 1).map(r => {
      const rec = {};
      pick.forEach(([c, i]) => { rec[keep[c]] = r[i] || ''; });
      return rec;
    }));
  });
  return out;
}
"""


def read_screen(page) -> list[dict]:
    """현재 탭의 모든 프레임에서 교육과정 표의 행만 읽는다. 다른 사이트 프레임 등 못 읽는 곳은 건너뛴다."""
    rows = []
    for frame in page.frames:
        try:
            tables = frame.evaluate(EXTRACT_JS, KEEP_HEADERS)
        except Exception:
            continue                                 # 오류 내용도 남기지 않는다
        for t in tables:
            rows.extend(t)
    return rows


def clean_rows(raw: list[dict]) -> list[dict]:
    """빈 줄·반복 머리글을 빼고, 한글/영문 과목명을 나누고, 같은 과목은 하나만 남긴다."""
    seen, out = set(), []
    for r in raw:
        name = r.get("name", "").strip()
        if not name or name.replace(" ", "") == "교과목명":
            continue
        rec = {c: r.get(c, "").strip() for c in GLS_COLUMNS}
        # "AI캡스톤디자인 / AI Capstone Design" → 한글명, 영문명
        parts = [p.strip() for p in name.split(" / ")]
        rec["name"], rec["name_en"] = parts[0], " ".join(parts[1:])
        m = re.match(r"\s*(\d+(?:\.\d+)?)", rec["credits"])
        rec["credits"] = m.group(1) if m else ""
        # 대학원-교육과정 화면은 영역구분이 비어 있다. 과목구분 '학사/석사' = 학석공통 (2026-11-24 확인)
        if not rec["category"] and re.sub(r"\s", "", rec["level"]) == "학사/석사":
            rec["category"] = "학석공통"
        k = rec["course_code"] or name_key(rec["name"])
        if k in seen:
            continue
        seen.add(k)
        out.append(rec)
    return out


def merge_with_seed(gls: list[dict], collected_at: str):
    """로드맵 seed 의 각 과목에 GLS 학수번호·학점을 과목명으로 맞춘다. (예전 normalize.py 규칙 그대로)"""
    seed = list(csv.DictReader(open(SEED, encoding="utf-8")))
    by_key: dict[str, list[dict]] = {}
    for g in gls:
        by_key.setdefault(name_key(g["name"]), []).append(g)
    seed_count: dict[str, int] = {}
    for s in seed:
        seed_count[name_key(s["name"])] = seed_count.get(name_key(s["name"]), 0) + 1

    report, merged, used = [], [], set()
    for s in seed:
        key = name_key(s["name"])
        cands = [c for c in by_key.get(key, []) if id(c) not in used]   # 한 GLS 행은 한 번만 쓴다
        if seed_count[key] > 1:
            # 로드맵에 같은 이름이 여러 번(예: 정보보호개론 전공심화/학석공통) → 구분이 같은 것만 인정
            cands = [c for c in cands if c["category"] == s["category"]]
        elif len(cands) > 1:
            cands = [c for c in cands if s["category"] in c["category"]] or cands
        row = {c: s.get(c, "") for c in SEED_COLUMNS}
        if len(cands) == 1:
            g = cands[0]
            used.add(id(g))
            row.update(course_code=g["course_code"], credits=g["credits"], name_en=g["name_en"],
                       gls_years=g["years"], input_method="crawl", collected_at=collected_at,
                       source=(s.get("source", "") + " + GLS 교육과정").strip(" +"))
            if g["category"] and g["category"] != s["category"]:
                report.append(f"[구분 다름] {s['name']}: 로드맵 {s['category']} / GLS {g['category']}")
        elif len(cands) > 1:
            report.append(f"[헷갈림] {s['name']} ({s['category']}): GLS 후보 "
                          + ", ".join(c["course_code"] or "?" for c in cands) + " → 직접 골라 넣기")
        else:
            report.append(f"[GLS에 없음] {s['name']} ({s['category']})")
        merged.append(row)

    seed_keys = {name_key(s["name"]) for s in seed}
    for g in gls:
        if id(g) not in used and name_key(g["name"]) not in seed_keys:
            report.append(f"[로드맵에 없음] {g['course_code']} {g['name']} ({g['category']})")
    return merged, report


def write_csv(path: Path, rows, columns):
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def save(raw: list[dict], collected_at: str) -> int:
    gls = clean_rows(raw)
    if not gls:
        print("교육과정 표를 못 찾아서 저장하지 않았어요. '조회'를 누른 뒤 Enter 를 눌렀는지 확인하세요.")
        return 1

    hits = privacy_check(gls)
    if hits:
        print(f"개인정보로 보이는 값 {len(hits)}개가 있어 아무것도 저장하지 않았어요:")
        print("\n".join("  - " + h for h in hits))
        return 2

    merged, report = merge_with_seed(gls, collected_at)
    hits = privacy_check(merged)
    if hits:
        print(f"합친 결과에 개인정보로 보이는 값 {len(hits)}개가 있어 아무것도 저장하지 않았어요:")
        print("\n".join("  - " + h for h in hits))
        return 2

    OUT_DIR.mkdir(exist_ok=True)
    write_csv(OUT_DIR / "gls_courses.csv", gls, GLS_COLUMNS)
    write_csv(OUT_DIR / "gls_roadmap_merged.csv", merged, SEED_COLUMNS)
    filled = sum(1 for m in merged if m["course_code"])
    summary = [f"수집 시각: {collected_at}",
               f"GLS 교육과정 표의 과목: {len(gls)}개",
               f"로드맵 {len(merged)}과목 중 학수번호 채움 {filled}개, 못 채움 {len(merged) - filled}개", ""]
    (OUT_DIR / "gls_report.txt").write_text("\n".join(summary + report) + "\n", encoding="utf-8")
    print("\n".join(summary[1:3]))
    print(f"결과: {OUT_DIR}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="GLS 교육과정 표 수집 (사람이 직접 로그인, 결과 파일만 저장)")
    ap.add_argument("--test-url", help=argparse.SUPPRESS)   # 테스트용: 가짜 페이지를 열고 한 번 읽고 끝냄
    args = ap.parse_args()

    from playwright.sync_api import sync_playwright

    raw: list[dict] = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=bool(args.test_url), args=["--start-maximized"])
        try:
            # 임시 브라우저: 저장된 쿠키 없음, 다운로드 받지 않음, 닫으면 로그인 상태도 사라짐
            context = browser.new_context(no_viewport=True, accept_downloads=False)
            page = context.new_page()
            page.goto(args.test_url or DEFAULT_URL)

            if args.test_url:
                raw.extend(read_screen(page))
            else:
                print("\n1) 열린 브라우저에서 직접 로그인하세요.")
                print("2) 수업영역 > 교육과정 > 학사과정-교육과정 으로 이동하세요.")
                print("3) 교육과정년도·학과를 고르고 '조회'를 누른 뒤, 여기서 Enter 를 누르세요.")
                print("4) 표를 아래로 스크롤해서 새 과목이 보이면 Enter 를 또 누르세요 (중복은 자동으로 걸러요).")
                print("   대학원-교육과정 화면도 같은 방법으로 읽을 수 있어요.")
                print("5) 다 읽었으면 q 를 입력하고 Enter. 그때 한 번만 저장해요.\n")
                while True:
                    cmd = input("[Enter] 읽기 / [q] 저장하고 끝내기 > ").strip().lower()
                    if cmd == "q":
                        break
                    rows = read_screen(context.pages[-1])   # 새 탭에서 열었을 수도 있으니 가장 최근 탭
                    print(f"  읽음: {len(rows)}줄 (지금까지 {len(raw) + len(rows)}줄, 아직 저장 안 함)")
                    raw.extend(rows)
            context.close()
        finally:
            browser.close()

    collected_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    code = save(raw, collected_at)
    if not args.test_url:
        print("\n브라우저 로그인 상태는 남지 않았어요. 정보광장은 직접 로그아웃해 주세요.")
    return code


if __name__ == "__main__":
    sys.exit(main())
