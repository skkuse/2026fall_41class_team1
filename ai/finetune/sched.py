"""모델이 고른 순위 목록 → 학기 배치(결정적). 개설 학기(1·2학기), 학기당 상한, 선수과목 순서를 코드가 보장한다."""
from catalog import COURSES, PREREQ, idx, lbl
from engine import allowed, cap_of, max_total, make_pool, LAST


def schedule(st, ranked_codes):
    cur, done = idx(st["semester"]), set(st["completed_courses"])
    pool, cap = set(make_pool(st)), cap_of(st)
    count, planned = {i: 0 for i in range(cur, LAST + 1)}, {}
    want = []
    for c in ranked_codes:                       # 후보 밖·이수·중복 제거, 순위 유지
        if c in pool and c not in done and c not in want:
            want.append(c)
    want = want[:max_total(st)]
    wset = set(want)

    def place(code, stack=()):
        if code in planned:
            return True
        if code in stack:
            return False
        lo = cur
        for p in PREREQ.get(code, []):
            if p in done:
                continue
            if p not in wset or not place(p, stack + (code,)):
                return False
            lo = max(lo, planned[p] + 1)
        for i in range(lo, LAST + 1):
            if allowed(code, i) and count[i] < cap:
                planned[code] = i
                count[i] += 1
                return True
        return False

    for c in want:
        place(c)
    out = [dict(rank=r, course_code=c, semester=lbl(planned[c]))
           for r, c in enumerate([c for c in want if c in planned], 1)]
    return sorted(out, key=lambda x: (idx(x["semester"]), x["rank"]))
