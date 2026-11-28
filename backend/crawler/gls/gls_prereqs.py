"""GLS 수업계획서에서 '선이수과목' 칸만 가져오는 도구. (사람이 직접 로그인하고, 직접 계획서를 연다)

이 도구가 읽는 것 (계획서 창의 아래 3칸 말고는 브라우저 밖으로 꺼내지 않는다)
    학년도/학기          예: 2026 - 2 학기
    교과목명(학수번호)   예: 시스템프로그램 (SWE2001-41)  → 교과목명, 학수번호, 분반으로 나눔
    선이수과목           예: 프로그래밍기초와실습, 자료구조   (일반 양식은 '선이수과목(권장)')
    ABEEK 영역구분·인증구분  예: 인증필수 / 필수   (공학인증 양식에만 있음, 저장만 하고 추천에는 아직 안 씀)

읽지 않는 것
    담당교수, 연락처, 이메일, 핸드폰, 강의실, 수업시간, 강의 내용, 평가 방법 등 나머지 전부

안전 규칙
- 로그인, 메뉴 이동, 학기 선택, 돋보기(계획서 열기) 클릭은 전부 사람이 직접 한다.
  도구는 클릭·입력·이동을 하지 않고, Enter 를 누른 순간 열려 있는 계획서 창에서 위 4칸만 읽는다.
- 비밀번호는 코드에도, 파일에도, .env 에도 없다. 임시 브라우저라 창을 닫으면 로그인 상태도 사라진다.
- 화면 HTML, 캡처, 페이지 주소, 계획서 원문은 저장하지 않는다.
- 저장 직전에 개인정보(이메일·전화번호·학번 모양) 검사를 하고, 하나라도 있으면 아무것도 저장하지 않는다.
- 자동·주기 실행용이 아니다. 1년에 한 번 정도 사람이 직접 돌린다.

사용법 (backend/crawler/gls 폴더에서, venv 를 켠 상태로)
    python gls_prereqs.py            # 학기는 계획서 창의 '학년도/학기' 칸에서 읽는다

결과 (out/ 폴더, .gitignore 에 들어 있어 커밋되지 않음)
    out/gls_prereqs_<학기>.csv         과목별 선이수과목 (한 줄에 선이수과목 하나, 학수번호를 찾아 붙임)
    out/gls_prereqs_<학기>_report.txt  읽은 계획서 수, 선이수가 있는 과목, 학수번호를 못 찾은 선이수과목
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))   # backend/crawler/ 의 공용 파일
from course_names import name_key  # noqa: E402
from privacy import privacy_check  # noqa: E402

DEFAULT_URL = "https://kingoinfo.skku.edu"
OUT_DIR = HERE / "out"
CATALOG = HERE.parents[1] / "db" / "homepage_courses_all.json"   # 선이수과목 이름 → 학수번호 찾기용

CODE_RE = re.compile(r"\b([A-Z]{3}\d{4})(?:\s*-\s*(\d{1,3}))?\b")

# 브라우저 안에서 실행되는 스크립트. (2026-11-29 실제 '수업계획서-공학인증' 창 구조에 맞춤)
# 1) 화면에 보이는 '선이수과목' 글자를 찾고, 그것을 감싼 계획서 창(화면 폭의 85%보다 좁은 가장 바깥 영역)을 범위로 정한다.
# 2) 그 범위 안에서 '선이수과목', '교과목명(학수번호)', '학년도/학기' 글자의 바로 오른쪽 칸 값만 읽는다.
# 3) 그 3개 값만 돌려준다. 담당교수·연락처·이메일·핸드폰 등 다른 칸의 값은 읽지도, 돌려주지도 않는다.
EXTRACT_JS = r"""
() => {
  const norm = s => (s || '').replace(/\s+/g, '');
  const shown = el => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const TAGS = 'div,span,td,th,label,p';
  const labelsIn = (scope, text) => [...scope.querySelectorAll(TAGS)].filter(el =>
    shown(el) && norm(el.innerText) === text &&
    ![...el.children].some(c => norm(c.innerText) === text));          // 가장 안쪽 글자 칸만
  const valueRightOf = (label, scope) => {
    const lr = label.getBoundingClientRect();
    const cy = (lr.top + lr.bottom) / 2;
    const sameRow = el => {
      if (el === label || el.contains(label) || label.contains(el) || !shown(el)) return false;
      const r = el.getBoundingClientRect();
      return r.left >= lr.right - 2 && r.top <= cy && r.bottom >= cy;
    };
    const dist = el => el.getBoundingClientRect().left - lr.right;
    // 바로 오른쪽 입력칸(input/textarea) 하나
    const inputs = [...scope.querySelectorAll('input,textarea')].filter(sameRow).sort((a, b) => dist(a) - dist(b));
    if (inputs.length) return (inputs[0].value || '').trim();
    // 입력칸이 없으면 바로 오른쪽의 가장 작은 글자 칸 하나
    const boxes = [...scope.querySelectorAll(TAGS)].filter(el => sameRow(el) && norm(el.innerText) &&
      ![...el.children].some(c => norm(c.innerText)));
    boxes.sort((a, b) => dist(a) - dist(b));
    return boxes.length ? boxes[0].innerText.replace(/\s+/g, ' ').trim() : '';
  };

  // 칸 이름이 계획서 양식마다 조금 다를 수 있어 비슷한 이름도 받는다
  // 공학인증 양식은 '선이수과목', 일반 양식은 '선이수과목(권장)' (2026-11-29 확인)
  const PRE_LABELS = ['선이수과목', '선이수과목(권장)', '선수과목', '선수과목(권장)', '선수교과목', '선이수교과목'];
  const pre = PRE_LABELS.flatMap(t => labelsIn(document, t));
  if (pre.length !== 1) {
    // 문제 찾기용 정보 (개인정보가 아닌 화면 글자만):
    //  - '수업계획서'로 시작하는 짧은 제목 글자 (예: 수업계획서-공학인증, 수업계획서조회)
    //  - '수업계획서 입력방식' 칸 값이 화면입력/파일 계열인지
    const titles = [...new Set([...document.querySelectorAll(TAGS)].filter(el => shown(el) &&
      /^수업계획서/.test(norm(el.innerText)) && norm(el.innerText).length <= 20 &&
      ![...el.children].some(c => norm(c.innerText) === norm(el.innerText))).map(el => norm(el.innerText)))];
    const im = labelsIn(document, '수업계획서입력방식');
    let method = '';
    if (im.length === 1) {
      const v = norm(valueRightOf(im[0], document.body));
      method = /^(화면입력|파일|첨부|파일첨부|파일업로드|업로드)/.test(v) ? v : (v ? '기타' : '');
    }
    return {status: pre.length ? 'many' : 'none',
            diag: {prereq_labels: pre.length, titles: titles.slice(0, 5), input_method: method}};
  }

  let scope = pre[0];
  for (let el = pre[0].parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.getBoundingClientRect().width < window.innerWidth * 0.85) scope = el;
  }
  const read = text => { const l = labelsIn(scope, text); return l.length === 1 ? valueRightOf(l[0], scope) : ''; };
  return {
    status: 'ok',
    prereq: valueRightOf(pre[0], scope),
    prereq_label: norm(pre[0].innerText),          // 칸 이름 그대로 (예: 선이수과목 / 선이수과목(권장))
    title: read('교과목명(학수번호)'),
    term: read('학년도/학기'),
    abeek_area: read('영역구분'),                  // 공학인증 양식의 ABEEK 과목정보 (일반 양식에는 없음)
    abeek_type: read('인증구분'),
    // 문제 찾기용: 글자 칸을 찾았는지 개수만 (값 없음)
    diag: {title_label: labelsIn(scope, '교과목명(학수번호)').length,
           term_label: labelsIn(scope, '학년도/학기').length,
           scope_width_ratio: Math.round(scope.getBoundingClientRect().width / window.innerWidth * 100) / 100},
  };
}
"""


def read_popup_once(context) -> dict:
    """열려 있는 모든 탭·창(새 창으로 뜬 계획서 포함)의 모든 프레임에서 계획서 창을 찾아 3칸만 읽는다."""
    result = {"status": "none", "diag": {"tabs": len(context.pages)}}
    for page in reversed(context.pages):             # 가장 최근에 열린 창부터
        for frame in page.frames:
            try:
                r = frame.evaluate(EXTRACT_JS)
            except Exception:
                continue                              # 오류 내용도 남기지 않는다
            if r.get("status") == "ok":
                return r
            if r.get("status") == "many" or (r.get("diag") or {}).get("titles"):
                result = {**r, "diag": {**(r.get("diag") or {}), "tabs": len(context.pages)}}
    return result


def read_popup(context, tries: int = 3) -> dict:
    """계획서 창이 늦게 뜰 수 있어 1초 간격으로 몇 번 더 찾아본다."""
    r = read_popup_once(context)
    for _ in range(tries - 1):
        if r.get("status") == "ok":
            break
        time.sleep(1)
        r = read_popup_once(context)
    return r


TITLE_RE = re.compile(r"^(.*?)\s*\(\s*([A-Z]{3}\d{4})\s*(?:-\s*(\d{1,3}))?\s*\)\s*$")
TERM_RE = re.compile(r"(\d{4})\s*-\s*(\d)\s*학기")


def tidy(r: dict) -> dict | None:
    """'시스템프로그램 (SWE2001-41)' → 교과목명·학수번호·분반, '2026 - 2 학기' → '2026-2'. 모양이 다르면 버린다."""
    m = TITLE_RE.match(r.get("title", "").strip())
    if not m:
        return None
    t = TERM_RE.search(r.get("term", ""))
    return {
        "course_code": m.group(2),
        "section": m.group(3) or "",
        "name": m.group(1).strip(),
        "term": f"{t.group(1)}-{t.group(2)}" if t else "",
        "prerequisite_text": re.sub(r"\s+", " ", r.get("prereq") or "").strip(),
        # 계획서의 칸 이름: '선이수과목'(공학인증 양식) / '선이수과목(권장)'(일반 양식). 필수·권장 판단은 팀이 한다.
        "prerequisite_label": r.get("prereq_label", ""),
        "abeek_area": (r.get("abeek_area") or "").strip(),     # 예: 인증필수 (공학인증 양식에만 있음)
        "abeek_type": (r.get("abeek_type") or "").strip(),     # 예: 필수
    }


def split_prereqs(text: str) -> list[str]:
    """'프로그래밍기초와실습, 자료구조' → ['프로그래밍기초와실습', '자료구조']"""
    parts = re.split(r"[,，、;/]|\s및\s|\n", text or "")
    return [p.strip() for p in parts if p.strip() and p.strip() not in {"-", "없음", "없 음"}]


def load_catalog() -> list[dict]:
    if not CATALOG.exists():
        return []
    return json.loads(CATALOG.read_text(encoding="utf-8"))


def match_code(prereq: str, catalog: list[dict]) -> tuple[str, str]:
    """선이수과목 이름으로 학수번호를 찾는다. (학사 과목 우선)
    exact: 이름이 같음 / prefix_check: '자료구조' → '자료구조개론' 처럼 앞부분만 같아 사람이 확인해야 함 / none: 못 찾음"""
    k = name_key(prereq)
    if not k:
        return "", "none"
    hak = [c for c in catalog if c.get("program") == "학사"] or catalog
    for pool in (hak, catalog):
        exact = [c for c in pool if name_key(c["name"]) == k]
        if len({c["course_code"] for c in exact}) == 1:
            return exact[0]["course_code"], "exact"
    for pool in (hak, catalog):
        pre = [c for c in pool if name_key(c["name"]).startswith(k)]
        if len({c["course_code"] for c in pre}) == 1:
            return pre[0]["course_code"], "prefix_check"
    return "", "none"


def save(records: list[dict], collected_at: str) -> int:
    if not records:
        print("읽은 계획서가 없어서 저장하지 않았어요.")
        return 1
    hits = privacy_check(records)
    if hits:
        print(f"개인정보로 보이는 값 {len(hits)}개가 있어 아무것도 저장하지 않았어요:")
        print("\n".join("  - " + h for h in hits))
        return 2

    terms = sorted({r["term"] for r in records if r["term"]})
    term = "_".join(terms) or "term"
    catalog = load_catalog()
    rows, report_none, report_check = [], [], []
    for r in records:
        names = split_prereqs(r["prerequisite_text"])
        base = {"course_code": r["course_code"], "course_name": r["name"], "section": r["section"],
                "prerequisite_text": r["prerequisite_text"], "prerequisite_label": r["prerequisite_label"],
                "abeek_area": r["abeek_area"], "abeek_type": r["abeek_type"],
                "term": r["term"], "collected_at": collected_at,
                "source": f"GLS 수업계획서 {r['term']} {r['course_code']}-{r['section']}".strip()}
        if not names:
            rows.append({**base, "prerequisite_name": "", "prerequisite_code": "", "match": "no_prereq"})
            continue
        for n in names:
            code, how = match_code(n, catalog)
            rows.append({**base, "prerequisite_name": n, "prerequisite_code": code, "match": how})
            if how == "none":
                report_none.append(f"{r['course_code']} {r['name']}: '{n}'")
            elif how == "prefix_check":
                report_check.append(f"{r['course_code']} {r['name']}: '{n}' → {code} (이름 앞부분만 같음, 확인 필요)")

    cols = ["course_code", "course_name", "section", "prerequisite_name", "prerequisite_code", "match",
            "prerequisite_label", "prerequisite_text", "abeek_area", "abeek_type", "term", "source", "collected_at"]
    OUT_DIR.mkdir(exist_ok=True)
    tag = re.sub(r"[^0-9A-Za-z-]", "", term) or "term"      # 학기별로 파일을 따로 만든다 (덮어쓰기 방지)
    with (OUT_DIR / f"gls_prereqs_{tag}.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)

    courses = {r["course_code"] for r in records}
    with_pre = {r["course_code"] for r in records if split_prereqs(r["prerequisite_text"])}
    # 같은 과목인데 분반마다 선이수과목이 다르면 알려 준다
    by_course: dict[str, set[str]] = {}
    for r in records:
        by_course.setdefault(r["course_code"], set()).add(r["prerequisite_text"])
    differ = [f"{c}: " + " / ".join(sorted(v)) for c, v in by_course.items() if len(v) > 1]

    lines = [f"수집 시각: {collected_at}", f"계획서 학기: {', '.join(terms) or '(못 읽음)'}",
             f"읽은 계획서: {len(records)}개 (과목 {len(courses)}개)",
             f"선이수과목이 적힌 과목: {len(with_pre)}개", "",
             "[칸 이름별 계획서 수] (공학인증 양식 '선이수과목' / 일반 양식 '선이수과목(권장)')",
             *[f"{k or '(빈칸)'}: {v}개" for k, v in sorted(
                 {lb: sum(1 for r in records if r['prerequisite_label'] == lb)
                  for lb in {r['prerequisite_label'] for r in records}}.items())], "",
             "[ABEEK(공학인증) 과목] 영역구분/인증구분",
             *(sorted({f"{r['course_code']} {r['name']}: {r['abeek_area']} / {r['abeek_type']}"
                       for r in records if r['abeek_area'] or r['abeek_type']}) or ["(없음)"]), "",
             "[학수번호를 못 찾은 선이수과목] → 직접 확인", *(report_none or ["(없음)"]), "",
             "[이름 앞부분만 같아 확인이 필요한 것]", *(report_check or ["(없음)"]), "",
             "[분반마다 선이수과목이 다른 과목]", *(differ or ["(없음)"])]
    (OUT_DIR / f"gls_prereqs_{tag}_report.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines[2:4]))
    print(f"결과: {OUT_DIR}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="GLS 수업계획서의 선이수과목 칸만 수집 (사람이 직접 로그인·클릭)")
    ap.add_argument("--test-url", help=argparse.SUPPRESS)   # 테스트용: 가짜 페이지를 열고 한 번 읽고 끝냄
    args = ap.parse_args()

    from playwright.sync_api import sync_playwright

    records: dict[tuple[str, str], dict] = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=bool(args.test_url), args=["--start-maximized"])
        try:
            # 임시 브라우저: 저장된 쿠키 없음, 다운로드 받지 않음, 닫으면 로그인 상태도 사라짐
            context = browser.new_context(accept_downloads=False,
                                          **({"viewport": {"width": 1600, "height": 1000}} if args.test_url
                                             else {"no_viewport": True}))
            page = context.new_page()
            page.goto(args.test_url or DEFAULT_URL)

            if not args.test_url:
                print("\n1) 열린 브라우저에서 직접 로그인하세요.")
                print("2) 수업영역 > 수업계획서 > 수업계획서조회 에서 학기를 고르고 '조회'를 누르세요.")
                print("3) 과목의 돋보기를 눌러 계획서 창을 연 뒤, 여기서 Enter 를 누르세요.")
                print("4) 계획서 창을 닫고 다음 과목을 열고 Enter … 반복 (과목당 분반 1개면 충분해요).")
                print("5) 다 했으면 q 를 입력하고 Enter. 그때 한 번만 저장해요.\n")
            while True:
                if not args.test_url:
                    cmd = input("[Enter] 열린 계획서 읽기 / [q] 저장하고 끝내기 > ").strip().lower()
                    if cmd == "q":
                        break
                r = read_popup(context)
                rec = tidy(r) if r.get("status") == "ok" else None
                if r.get("status") == "none":
                    print("  계획서 창에서 '선이수과목' 칸을 못 찾았어요. 창이 다 뜬 뒤 다시 Enter 를 누르거나 건너뛰세요.")
                    print(f"  (문제 찾기용, 값 없음) {r.get('diag')}")
                elif r.get("status") == "many":
                    print("  '선이수과목' 칸이 여러 개 보여요. 계획서 창을 하나만 열어 두고 다시 Enter 를 누르세요.")
                    print(f"  (문제 찾기용, 값 없음) {r.get('diag')}")
                elif rec is None:
                    print("  '교과목명(학수번호)' 칸을 못 읽었어요. 이 계획서는 건너뜁니다.")
                    print(f"  (문제 찾기용, 값 없음) {r.get('diag')}")
                elif privacy_check([rec]):
                    # 값은 화면에도 보여 주지 않고, 어느 칸인지만 알린다
                    cols = sorted({h.split("[")[1].split("]")[0] for h in privacy_check([rec])})
                    print(f"  개인정보로 보이는 값이 있어 이 계획서는 기록하지 않았어요 (칸: {', '.join(cols)}).")
                else:
                    key = (rec["course_code"], rec["section"])
                    again = " (다시 읽음)" if key in records else ""
                    records[key] = rec
                    n = len(split_prereqs(rec["prerequisite_text"]))
                    print(f"  읽음{again}: {rec['term']} {rec['course_code']}-{rec['section']} {rec['name']} | "
                          f"{rec['prerequisite_label']}: {rec['prerequisite_text'] or '없음'} ({n}개)  [지금까지 {len(records)}개, 아직 저장 안 함]")
                if args.test_url:
                    break
            context.close()
        finally:
            browser.close()

    collected_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    code = save(list(records.values()), collected_at)
    if not args.test_url:
        print("\n브라우저 로그인 상태는 남지 않았어요. 정보광장은 직접 로그아웃해 주세요.")
    return code


if __name__ == "__main__":
    sys.exit(main())
