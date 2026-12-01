"""후보 풀 생성 · 정답 초안(규칙 엔진) · 검증.

설계안 '슬롯 확정 규칙'을 따른다.
1) 슬롯 후보를 순서대로 보고 개설 Y(또는 미확인 U)인 첫 과목 선택
2) 권장 학기에 못 넣으면 다음 학기로 미룸(4-2까지)
3) 후보가 모두 막히면 experience_fallback (메타에만 기록)
4) 같은 과목이 두 슬롯에 걸리면 앞 슬롯이 가져감
5) 학기당 상한 5개(복수전공 3개), 넘치면 뒤 슬롯부터 다음 학기로
가정: 과목은 로드맵 학기(1·2학기)의 같은 학기에만 열린다. 타학과·미표기 과목은 매 학기.
"""
from catalog import (COURSES, PREREQ, CORE, PRESET, ROLE_SLOTS, COMBO_FIRST, CAREER_J,
                     CAREER_G, G_FIELD_COURSES, Slot, S, idx, lbl, FIELD_KO, ROLE_KO)

MAX_TOTAL = 12
LAST = 7  # 4-2


def cap_of(st):
    return 3 if st["double_major"] else 5


def max_total(st):
    return min(MAX_TOTAL, (LAST + 1 - idx(st["semester"])) * cap_of(st))


def allowed(code, i):
    t = COURSES[code]["term"]
    return t is None or (i % 2 + 1) == t


def make_pool(st):
    cur, done = idx(st["semester"]), set(st["completed_courses"])
    base = []
    for c in COURSES.values():
        if c["code"] in done or c["open"] == "N":
            continue
        if c["rec_idx"] is not None and c["rec_idx"] > cur + 3:
            continue
        # 남은 학기 중 열리는 학기가 하나라도 있어야 함
        if not any(allowed(c["code"], i) for i in range(cur, LAST + 1)):
            continue
        base.append(c["code"])
    bs = set(base)
    pool = [c for c in base if all(p in done or p in bs for p in PREREQ.get(c, []))]
    return pool


def pool_json(pool, st):
    out = []
    for code in pool:
        c = COURSES[code]
        d = {"code": code, "name": c["name"], "dept": c["dept"], "cat": c["cat"],
             "field": c["field"], "rec": c["rec"], "open": c["open"]}
        if code in PREREQ:
            d["pre"] = PREREQ[code]
        out.append(d)
    return out


def _slots(st):
    f, roles = st["field"], st["roles"]
    groups = {"core": list(CORE), "preset": [], "mod": []}
    preset = list(PRESET[f])
    if f == "E" and roles[:1] == ["U"]:  # U면 디바이스 쪽 → 시스템SW 선택을 뒤로
        preset.sort(key=lambda s: s.name == "시스템SW 선택")
    groups["preset"] = sorted(preset, key=lambda s: not s.required)
    mod = []
    if st["career"]["label"] == "J":
        for r in roles:
            first = COMBO_FIRST.get((f, r))
            if first:
                mod.append(S("직무" + r, f"{r}×{f} 우선", "3-1", [first], required=False))
            for cs in ROLE_SLOTS[r]:
                mod.append(S("직무" + r, ROLE_KO[r], "3-1", cs, required=False))
        for cs in CAREER_J:
            mod.append(S("진로J", "취업", "3-2", cs, required=False))
    else:
        for cs in CAREER_G[:2]:
            mod.append(S("진로G", "대학원", "3-1", cs, required=False))
        for cs in G_FIELD_COURSES[f]:
            mod.append(S("진로G", f"학석공통({f})", "3-1", cs, required=False))
        for cs in CAREER_G[2:]:
            mod.append(S("진로G", "대학원", "3-1", cs, required=False))
    groups["mod"] = mod
    return groups


def draft(st):
    cur, done = idx(st["semester"]), set(st["completed_courses"])
    pool = set(make_pool(st))
    cap = cap_of(st)
    count = {i: 0 for i in range(cur, LAST + 1)}
    planned, taken = {}, set()
    meta = {"fallback": [], "provisional": st["field"] == "T"}

    def place(code, start):
        first_ok = None
        for i in range(max(start, cur), LAST + 1):
            if not allowed(code, i):
                continue
            if first_ok is None:
                first_ok = i
            if count[i] >= cap:
                continue
            ok = True
            for p in PREREQ.get(code, []):
                if p in done:
                    continue
                if p not in planned or planned[p] >= i:
                    ok = False
            if ok:
                return i, first_ok
        return None, first_ok

    def try_place(sl, g):
        if any(c in done for c in sl.cands):
            return None
        for k, code in enumerate(sl.cands):
            c = COURSES[code]
            if code in taken or code not in pool or c["open"] == "N":
                continue
            i, first_ok = place(code, sl.start)
            if i is None:
                continue
            flags = []
            if k > 0:
                flags.append("대체과목")
            if c["dept"] != "SWE":
                flags.append("타학과")
            if c["open"] == "U":
                flags.append("개설미확인")
            if first_ok is not None and i > first_ok:
                flags.append("학기밀림")
            if sl.provisional:
                flags.append("T임시프리셋")
            planned[code] = i
            taken.add(code)
            count[i] += 1
            return dict(code=code, sem=i, group=sl.group, slot=sl.name, flags=flags)
        if sl.fb and all(COURSES[c]["open"] == "N" for c in sl.cands) \
                and not any(c in done for c in sl.cands):
            note = f"{sl.name}→{sl.fb}"
            if note not in meta["fallback"]:
                meta["fallback"].append(note)
        return None

    K = max_total(st)
    m, p = (3, 5) if K >= 10 else (2, 3)
    quota = {"core": K - m - p, "preset": p, "mod": m}
    groups = _slots(st)
    sel, left = [], {g: [] for g in groups}
    for g in ("core", "preset", "mod"):
        n = 0
        for sl in groups[g]:
            if n >= quota[g]:
                left[g].append(sl)
                continue
            r = try_place(sl, g)
            if r:
                sel.append(r)
                n += 1
    for g in ("core", "preset", "mod"):  # 남은 자리는 우선순위 순으로 채움
        for sl in left[g]:
            if len(sel) >= K:
                break
            r = try_place(sl, g)
            if r:
                sel.append(r)
    # 선택에서 빠진 선수과목 때문에 깨지는 항목 제거
    changed = True
    while changed:
        changed = False
        sc = {x["code"] for x in sel}
        for x in list(sel):
            if any(p not in done and p not in sc for p in PREREQ.get(x["code"], [])):
                sel.remove(x)
                changed = True
    for r, x in enumerate(sel, 1):
        x["rank"] = r
    recs = sorted(sel, key=lambda x: (x["sem"], x["rank"]))
    out = [dict(rank=x["rank"], course_code=x["code"], semester=lbl(x["sem"]),
                reason=COURSES[x["code"]]["blurb"], flags=x["flags"], slot=f'{x["group"]}:{x["slot"]}')
           for x in recs]
    return out, meta


def validate(st, recs, pool=None):
    """recs: [{course_code, semester, rank}] → 오류 문자열 리스트"""
    errs = []
    cur, done = idx(st["semester"]), set(st["completed_courses"])
    pool = set(pool if pool is not None else make_pool(st))
    cap, seen, per, sem_of = cap_of(st), set(), {}, {}
    if len(recs) > max_total(st):
        errs.append(f"개수 초과 {len(recs)}>{max_total(st)}")
    for r in recs:
        c, s = r["course_code"], r["semester"]
        if c not in COURSES:
            errs.append(f"없는 과목 {c}")
            continue
        if c in seen:
            errs.append(f"중복 {c}")
        seen.add(c)
        if c in done:
            errs.append(f"이미 이수 {c}")
        if c not in pool:
            errs.append(f"후보 밖 {c}({COURSES[c]['name']})")
        try:
            i = idx(s)
        except Exception:
            errs.append(f"학기 형식 {c}:{s}")
            continue
        if not (cur <= i <= LAST):
            errs.append(f"학기 범위 {c}:{s}")
            continue
        if not allowed(c, i):
            errs.append(f"개설 학기 아님 {c}:{s}")
        per[i] = per.get(i, 0) + 1
        sem_of[c] = i
    for i, n in per.items():
        if n > cap:
            errs.append(f"학기당 상한 {lbl(i)}:{n}>{cap}")
    for c, i in sem_of.items():
        for p in PREREQ.get(c, []):
            if p in done:
                continue
            if p not in sem_of or sem_of[p] >= i:
                errs.append(f"선수과목 {COURSES[c]['name']}←{COURSES[p]['name']}")
    return errs


def track_label(st):
    f = FIELD_KO[st["field"]]
    if st["career"]["label"] == "J" and st["roles"]:
        return f"{f} · {ROLE_KO[st['roles'][0]]} 기준"
    if st["subfield_tags"]:
        return f"{f} · {st['subfield_tags'][0]} 기준"
    return f"{f} 기준"
