"""검수 끝난 review.xlsx → 파인튜닝 JSONL + 검수 통계.

사용: .venv/bin/python finalize.py [out/review.xlsx]
- '학생' 시트 검수상태가 OK/수정함인 학생만 사용 (미검수는 제외)
- 규칙 위반이 있으면 그 학생은 제외하고 목록을 출력
- 산출: out/train.jsonl, out/val.jsonl, out/test.jsonl (OpenAI chat 형식), out/review_stats.json
"""
import json, sys
from collections import Counter, defaultdict
from openpyxl import load_workbook
from catalog import COURSES
from engine import validate, make_pool, track_label
from prompt_fmt import SYSTEM, render_user, render_answer


def main():
    args = [x for x in sys.argv[1:] if not x.startswith("--")]
    accept_all = "--accept-all" in sys.argv   # 검수 없이 규칙 초안을 그대로 채택(미검수 학생 포함)
    path = args[0] if args else "out/review.xlsx"
    students = {}
    for l in open("out/students.jsonl"):
        s = json.loads(l)
        students[s["id"]] = s
    system = SYSTEM
    wb = load_workbook(path)
    status = {r[0].value: (r[14].value or "미검수") for r in wb["학생"].iter_rows(min_row=2)}
    rows = defaultdict(list)
    for r in wb["추천"].iter_rows(min_row=2, values_only=True):
        if r[0]:
            rows[r[0]].append(r)

    out, bad, stats = defaultdict(list), [], Counter()
    changed_students = 0
    for sid, stt in status.items():
        if stt == "미검수" and accept_all:
            stats["검수없이채택"] += 1
        elif stt not in ("OK", "수정함"):
            stats["미검수"] += 1
            continue
        s = students[sid]
        recs = []
        for r in rows[sid]:
            (_, d_rank, d_code, d_sem, d_reason, _n, _f, f_rank, f_code, f_sem, f_reason, delete, _fn) = r
            if str(delete or "").strip().upper() == "Y":
                continue
            if not f_code:
                continue
            recs.append(dict(course_code=str(f_code).strip(), semester=str(f_sem).strip(),
                             reason=str(f_reason or "").strip(), _rank=f_rank if f_rank is not None else 99,
                             _draft=(d_code, d_sem, d_rank, d_reason)))
        errs = validate(s["user"]["student"], recs)
        for r in recs:
            if len(r["reason"]) > 25:
                errs.append(f"이유 25자 초과 {r['course_code']}")
            if not r["reason"]:
                errs.append(f"이유 없음 {r['course_code']}")
        if errs:
            bad.append((sid, errs))
            continue
        recs.sort(key=lambda r: (r["_rank"]))
        for k, r in enumerate(recs, 1):
            r["rank"] = k
        # 수정 통계
        dmap = {d["course_code"]: d for d in s["draft"]}
        fcodes = {r["course_code"] for r in recs}
        added = fcodes - set(dmap)
        removed = set(dmap) - fcodes
        stats["학생"] += 1
        stats["추가"] += len(added)
        stats["삭제/교체"] += len(removed)
        moved = reordered = reason_edit = 0
        for r in recs:
            d = dmap.get(r["course_code"])
            if not d:
                continue
            moved += d["semester"] != r["semester"]
            reordered += d["rank"] != r["rank"]
            reason_edit += d["reason"] != r["reason"]
        stats["학기이동"] += moved
        stats["순위변경"] += reordered
        stats["이유수정"] += reason_edit
        if added or removed or moved or reordered or reason_edit:
            changed_students += 1
        recs.sort(key=lambda r: (r["semester"], r["rank"]))
        ans = {"track_label": s["label"],
               "recommendations": [dict(rank=r["rank"], course_code=r["course_code"],
                                        semester=r["semester"], reason=r["reason"]) for r in recs]}
        user = render_user(s["user"])
        out[s["split"]].append({"messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
            {"role": "assistant", "content": render_answer(ans)}], "id": sid})
    for sp, items in out.items():
        with open(f"out/{sp}.jsonl", "w") as f:
            for it in items:
                f.write(json.dumps(it, ensure_ascii=False) + "\n")
    stats["수정된 학생"] = changed_students
    json.dump(dict(stats), open("out/review_stats.json", "w"), ensure_ascii=False, indent=1)
    print("내보냄:", {k: len(v) for k, v in out.items()})
    print("통계:", dict(stats))
    for sid, errs in bad:
        print("제외(위반):", sid, errs[:4])


if __name__ == "__main__":
    main()
