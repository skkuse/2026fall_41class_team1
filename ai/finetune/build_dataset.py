"""가상 학생 생성 → 규칙 엔진 정답 초안 → 검수용 엑셀.

사용: .venv/bin/python build_dataset.py [N=400] [seed=7]
산출: out/students.jsonl (입력+초안+메타), out/review.xlsx (검수 시트), prompts/system.txt
"""
import json, random, sys
from collections import Counter
from catalog import COURSES, PREREQ, FIELD_KO, ROLE_KO, idx, lbl
import mbti
from engine import make_pool, pool_json, draft, validate, max_total, cap_of, track_label

SYSTEM_PROMPT = """당신은 성균관대 소프트웨어학과 학생의 교과목 로드맵을 추천하는 모델입니다.
입력(JSON)의 student는 SW-MBTI 검사 결과와 현재 학기, 이수 과목이고 candidates는 추천 가능한 과목 목록입니다.
규칙:
- candidates에 있는 course_code만 사용합니다. 이미 이수한 과목은 candidates에 없습니다.
- 현재 학기(student.semester)부터 4-2까지 학기에 배치합니다. 과목의 rec 학기와 같은 학기(1학기/2학기)에만 열립니다. rec가 "-"이면 어느 학기든 가능합니다.
- constraints.max_total 이하로 추천하고, 한 학기에 max_per_semester개를 넘기지 않습니다.
- pre가 있는 과목은 선수과목을 이수했거나 더 이른 학기에 함께 추천한 경우에만 배치합니다.
- rank는 추천 우선순위(1이 가장 높음)입니다. reason은 25자 이내 한 줄로 씁니다.
- 출력은 {"track_label": ..., "recommendations": [{"rank","course_code","semester","reason"}]} JSON만 냅니다."""


def gen_completed(st, rng, quirk):
    cur, f = idx(st["semester"]), st["field"]
    done = set()
    for c in COURSES.values():
        code = c["code"]
        if c["dept"] != "SWE" or c["open"] == "N" and code != "SWE2019":
            continue
        if c["rec_idx"] is None:
            p = 0.04
        elif c["rec_idx"] >= cur:
            continue
        elif c["cat"] in ("기초필수", "전공코어") or code in ("TBD01", "TBD04"):
            p = 0.93
            if quirk == "delay":
                p = 0.6
        elif c["field"] == f:
            p = 0.65
        elif c["field"] == "":
            p = 0.55
        else:
            p = 0.6 if quirk == "offfield" else 0.28
        if c["cat"] == "학석공통":
            p *= 0.5
        if quirk == "sparse":
            p *= 0.5
        if code == "SWE2019":
            p = 0.9 if cur >= 2 else 0
        if rng.random() < p:
            done.add(code)
    # 선수과목 폐쇄
    ch = True
    while ch:
        ch = False
        for c in list(done):
            if any(p not in done for p in PREREQ.get(c, [])):
                done.discard(c)
                ch = True
    return sorted(done)


def main():
    N = int(sys.argv[1]) if len(sys.argv) > 1 else 400
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 7
    rng = random.Random(seed)
    sems = ["2-1", "2-2", "3-1", "3-2", "4-1"]
    cells = [(c, a, f, s) for c in "JG" for a in "MS" for f in "AEWCT" for s in sems]  # 100칸
    plan = []
    while len(plan) < N:
        cs = cells[:]
        rng.shuffle(cs)
        plan += cs
    plan = plan[:N]
    rng.shuffle(plan)

    students = []
    for n, (career, appr, field, sem) in enumerate(plan):
        resp, j = mbti.gen_resp(career, appr, field, rng)
        quirk = rng.choices([None, "sparse", "delay", "offfield"], [88, 4, 4, 4])[0]
        st = dict(approach=j["approach"], career=j["career"], field=j["field"],
                  subfield_tags=j["subfield_tags"], roles=j["roles"], semester=sem,
                  double_major=rng.random() < 0.2, completed_courses=[])
        st["completed_courses"] = gen_completed(st, rng, quirk)
        pool = make_pool(st)
        recs, meta = draft(st)
        errs = validate(st, recs, pool)
        assert not errs, (n, errs, st)
        mt = max_total(st)
        user = {"student": st,
                "constraints": {"max_total": mt, "max_per_semester": cap_of(st)},
                "candidates": pool_json(pool, st)}
        flags = []
        if j["career"]["clarity"] == "경계":
            flags.append("진로경계")
        if j["approach"]["clarity"] == "경계":
            flags.append("접근경계")
        if j["field_tied"]:
            flags.append("분야동점")
        if field == "T":
            flags.append("T임시프리셋")
        if quirk:
            flags.append("예외학생:" + quirk)
        if meta["fallback"]:
            flags.append("경험대체")
        students.append(dict(id=f"S{n:04d}", user=user, label=track_label(st),
                             draft=recs, meta=meta, flags=flags, quirk=quirk, resp=resp))

    ids = list(range(N))
    rng.shuffle(ids)
    nt, nv = int(N * .1), int(N * .1)
    for k, i in enumerate(ids):
        students[i]["split"] = "test" if k < nt else "val" if k < nt + nv else "train"

    with open("out/students.jsonl", "w") as f:
        for s in students:
            f.write(json.dumps(s, ensure_ascii=False) + "\n")
    open("prompts/system.txt", "w").write(SYSTEM_PROMPT)
    write_xlsx(students)
    report(students)


def write_xlsx(students):
    from openpyxl import Workbook
    from openpyxl.styles import PatternFill, Font, Alignment
    from openpyxl.worksheet.datavalidation import DataValidation
    wb = Workbook()
    ws0 = wb.active
    ws0.title = "README"
    for r in ["검수 방법",
              "1) '추천' 시트에서 최종_* 열을 고친다. (초안_* 열은 건드리지 않는다)",
              "   - 과목 교체: 최종_과목코드 수정 / 학기 이동: 최종_학기 수정 / 순위: 최종_순위 수정 / 이유: 최종_이유 수정",
              "   - 삭제: 삭제 열에 Y / 추가: 같은 학생ID로 행을 아래에 추가(초안 열은 비워 둠)",
              "2) 한 학생을 다 봤으면 '학생' 시트의 검수상태를 OK(그대로) 또는 수정함으로 바꾼다.",
              "3) finalize.py가 OK/수정함 학생만 학습 데이터로 내보내고, 규칙 위반이 있으면 알려 준다.",
              "주의 열(플래그): 대체과목/타학과/개설미확인/학기밀림/T임시프리셋 — 먼저 이 행들을 확인한다.",
              "이유 문구는 과목별 기본 문장이다. 학생 특성에 맞게 고칠 때만 수정한다."]:
        ws0.append([r])
    ws = wb.create_sheet("학생")
    ws.append(["학생ID", "split", "트랙", "접근(합계/선명도)", "진로(합계/선명도)", "분야", "세부태그", "직무", "학기", "복수전공",
               "이수과목", "후보수", "추천수", "플래그", "검수상태", "메모"])
    wr = wb.create_sheet("추천")
    wr.append(["학생ID", "초안_순위", "초안_과목코드", "초안_학기", "초안_이유", "과목명(초안)", "플래그",
               "최종_순위", "최종_과목코드", "최종_학기", "최종_이유", "삭제", "최종_과목명"])
    wc = wb.create_sheet("과목표")
    wc.append(["code", "name", "dept", "cat", "field", "rec", "open"])
    for c in COURSES.values():
        wc.append([c["code"], c["name"], c["dept"], c["cat"], c["field"], c["rec"], c["open"]])
    yellow = PatternFill("solid", fgColor="FFF2CC")
    row = 2
    for s in students:
        st = s["user"]["student"]
        ws.append([s["id"], s["split"], s["label"],
                   f'{st["approach"]["label"]} {st["approach"]["sum"]:+d}/{st["approach"]["clarity"]}',
                   f'{st["career"]["label"]} {st["career"]["sum"]:+d}/{st["career"]["clarity"]}',
                   st["field"], ",".join(st["subfield_tags"]), ",".join(st["roles"]), st["semester"],
                   "Y" if st["double_major"] else "N",
                   ", ".join(COURSES[c]["name"] for c in st["completed_courses"]),
                   len(s["user"]["candidates"]), len(s["draft"]), " ".join(s["flags"]), "미검수", ""])
        for r in s["draft"]:
            wr.append([s["id"], r["rank"], r["course_code"], r["semester"], r["reason"],
                       COURSES[r["course_code"]]["name"], " ".join(r["flags"]),
                       r["rank"], r["course_code"], r["semester"], r["reason"], "",
                       f'=IFERROR(VLOOKUP(I{row},과목표!A:B,2,0),"?")'])
            for col in "HIJK":
                wr[f"{col}{row}"].fill = yellow
            row += 1
    dv = DataValidation(type="list", formula1='"미검수,OK,수정함"', allow_blank=False)
    ws.add_data_validation(dv)
    dv.add(f"O2:O{len(students) + 1}")
    for sh, widths in ((ws, [8, 6, 22, 14, 14, 5, 14, 6, 6, 6, 60, 7, 7, 40, 8, 20]),
                       (wr, [8, 6, 11, 6, 28, 24, 22, 6, 11, 6, 28, 5, 24])):
        for i, w in enumerate(widths):
            sh.column_dimensions[chr(65 + i)].width = w
        sh.freeze_panes = "A2"
        for c in sh[1]:
            c.font = Font(bold=True)
    wr.auto_filter.ref = wr.dimensions
    ws.auto_filter.ref = ws.dimensions
    wb.save("out/review.xlsx")


def report(students):
    N = len(students)
    print(f"학생 {N}명  split:", dict(Counter(s['split'] for s in students)))
    print("유형:", dict(Counter(s['user']['student']['career']['label'] + s['user']['student']['approach']['label'] for s in students)))
    print("분야:", dict(Counter(s['user']['student']['field'] for s in students)))
    print("학기:", dict(Counter(s['user']['student']['semester'] for s in students)))
    print("추천 개수:", dict(sorted(Counter(len(s['draft']) for s in students).items())))
    cands = [len(s['user']['candidates']) for s in students]
    print(f"후보 수 평균 {sum(cands) / N:.0f} (최소 {min(cands)}, 최대 {max(cands)})")
    fl = Counter(f.split(':')[0] for s in students for f in s['flags'])
    print("학생 플래그:", dict(fl))
    rf = Counter(f for s in students for r in s['draft'] for f in r['flags'])
    print("추천 플래그:", dict(rf))
    # 과목별 추천 빈도 상위/하위
    cnt = Counter(r['course_code'] for s in students for r in s['draft'])
    print("추천된 서로 다른 과목:", len(cnt), "/", sum(1 for c in COURSES.values() if c['open'] != 'N'))
    print("상위:", [(COURSES[c]['name'], n) for c, n in cnt.most_common(8)])


if __name__ == "__main__":
    main()
