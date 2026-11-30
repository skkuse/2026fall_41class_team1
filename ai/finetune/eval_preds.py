"""예측 평가 (모델 무관: 파인튜닝·few-shot 모두 같은 스크립트로 채점).

사용: .venv/bin/python eval_preds.py out/test.jsonl preds.jsonl
  test.jsonl : finalize.py가 만든 정답(검수 완료)
  preds.jsonl: 한 줄에 {"id": "S0012", "output": "<모델 출력 문자열>"} (같은 id를 여러 번 넣으면 반복 일관성 계산)
지표
  json_ok      JSON 파싱 + 필수 키
  zero_viol    규칙 위반 0건인 학생 비율 / viol_avg 학생당 평균 위반 수
  recall/prec  정답 과목과 겹친 비율 (정답 대비 / 예측 대비)
  sem_agree    겹친 과목 중 학기가 같은 비율
  consistency  같은 학생 반복 실행 간 평균 Jaccard
"""
import json, sys, itertools
from collections import defaultdict
from engine import validate


def parse(text):
    try:
        t = text.strip()
        if t.startswith("```"):
            t = t.strip("`").split("\n", 1)[1]
        o = json.loads(t)
        recs = o["recommendations"]
        assert isinstance(recs, list)
        for r in recs:
            assert {"course_code", "semester"} <= set(r)
        return o
    except Exception:
        return None


def main(gold_path, pred_path):
    students = {}
    for l in open("out/students.jsonl"):
        s = json.loads(l)
        students[s["id"]] = s
    gold = {}
    for l in open(gold_path):
        g = json.loads(l)
        gold[g["id"]] = json.loads(g["messages"][2]["content"])["recommendations"]
    preds = defaultdict(list)
    for l in open(pred_path):
        p = json.loads(l)
        if p["id"] in gold:
            preds[p["id"]].append(p["output"])
    n = ok = zero = viol = 0
    rec_s = prec_s = sem_s = sem_n = 0.0
    cons = []
    for sid, outs in preds.items():
        sets = []
        for out in outs:
            n += 1
            o = parse(out)
            if not o:
                viol += 99
                sets.append(set())
                continue
            ok += 1
            recs = o["recommendations"]
            errs = validate(students[sid]["user"]["student"], recs)
            viol += len(errs)
            zero += not errs
            g = {r["course_code"]: r["semester"] for r in gold[sid]}
            p = {r["course_code"]: r["semester"] for r in recs}
            inter = set(g) & set(p)
            rec_s += len(inter) / max(len(g), 1)
            prec_s += len(inter) / max(len(p), 1)
            sem_s += sum(g[c] == p[c] for c in inter)
            sem_n += len(inter)
            sets.append(set(p))
        for a, b in itertools.combinations(sets, 2):
            cons.append(len(a & b) / max(len(a | b), 1))
    print(f"실행 {n}건 / 학생 {len(preds)}명")
    print(f"json_ok      {ok / n:.3f}")
    print(f"zero_viol    {zero / n:.3f}   viol_avg {viol / n:.2f}")
    print(f"recall       {rec_s / max(ok, 1):.3f}   precision {prec_s / max(ok, 1):.3f}")
    print(f"sem_agree    {sem_s / max(sem_n, 1):.3f}")
    if cons:
        print(f"consistency  {sum(cons) / len(cons):.3f}  (쌍 {len(cons)})")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
