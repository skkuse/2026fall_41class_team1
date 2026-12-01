"""SW-MBTI 미니검사 v4 판정 + 응답 생성.

판정 규칙은 SW-MBTI_미니검사.xlsx '판정 방식' 시트를 그대로 옮김.
- 문항 응답 r: 왼쪽에 매우 가깝다 +2 / 약간 +1 / 반반 0 / 오른쪽 약간 -1 / 매우 -2
- 문항 점수 = 왼쪽이 M(J)을 가리키면 r, 아니면 -r  (M/J 쪽이 +)
"""
import random

APP_LEFT = "MSMSMS"   # Q1~Q6 왼쪽이 가리키는 쪽
CAR_LEFT = "JGJGJG"   # Q8~Q13
SCENES = [("A", "CV"), ("E", "Embedded"), ("W", "SE"), ("C", "SW 보안"), ("T", "알고리즘"),
          ("A", "NLP"), ("E", "Networks"), ("W", "HCI"), ("C", "시스템 보안"), ("T", "양자컴퓨팅"),
          ("A", "Web & IR"), ("E", "OS"), ("W", "Visualization"), ("C", "AI 보안"), ("T", "ML 이론")]
FIELDS = "AEWCT"
CLARITY = ["경계", "약간", "뚜렷"]


def _scores(resp, left):
    return [r if l in "MJ" else -r for r, l in zip(resp, left)]


def _axis(resp, left, pos, neg):
    sc = _scores(resp, left)
    total = sum(sc)
    if total > 0:
        label, boundary = pos, False
    elif total < 0:
        label, boundary = neg, False
    else:  # 합계 0이면 첫 문항 방향, 그것도 0이면 pos + 경계
        label = pos if sc[0] > 0 else neg if sc[0] < 0 else pos
        boundary = True
    a = abs(total)
    lv = 0 if a <= 2 else 1 if a <= 6 else 2
    # 일관성: 첫 두 문항(같은 것을 뒤집어 묻는 쌍)이 정반대 끝으로 갈리면 한 단계 낮춤
    if sc[0] * sc[1] < 0 and abs(sc[0]) == 2 and abs(sc[1]) == 2:
        lv = max(0, lv - 1)
    return {"sum": total, "label": label, "clarity": CLARITY[lv]}


def judge(resp, rng=None):
    """resp: dict(app=[6], car=[6], scenes=[idx...], roles=[3], tie_pick=None)"""
    approach = _axis(resp["app"], APP_LEFT, "M", "S")
    career = _axis(resp["car"], CAR_LEFT, "J", "G")
    counts = {f: 0 for f in FIELDS}
    for i in resp["scenes"]:
        counts[SCENES[i][0]] += 1
    top = max(counts.values())
    tied = [f for f in FIELDS if counts[f] == top]
    field = tied[0] if len(tied) == 1 else (resp.get("tie_pick") if resp.get("tie_pick") in tied else tied[0])
    tags = [SCENES[i][1] for i in resp["scenes"] if SCENES[i][0] == field]
    roles = []
    if career["label"] == "J":
        rs = resp["roles"]
        cnt = {r: rs.count(r) for r in "PUK"}
        order = sorted(cnt, key=lambda r: (-cnt[r], rs.index(r) if r in rs else 9))
        roles = [r for r in order if cnt[r] > 0][:2]
    return {"approach": approach, "career": career, "field": field,
            "subfield_tags": tags, "roles": roles, "field_tied": len(tied) > 1}


def _likert(score_target, rng, left_dir):
    """목표 점수(+면 M/J 쪽)를 문항 응답 r로 변환"""
    r = max(-2, min(2, round(score_target + rng.gauss(0, 0.7))))
    return r if left_dir in "MJ" else -r


def gen_resp(career, approach, field, rng):
    """원하는 (진로, 접근, 분야)가 나오도록 응답을 뽑는다(거절 샘플링)."""
    for _ in range(500):
        strength_a = rng.choice([rng.uniform(0.15, 0.6), rng.uniform(0.5, 1.0), rng.uniform(0.8, 1.0)])
        strength_c = rng.choice([rng.uniform(0.15, 0.6), rng.uniform(0.5, 1.0), rng.uniform(0.8, 1.0)])
        sa = (1 if approach == "M" else -1) * strength_a * 2
        sc = (1 if career == "J" else -1) * strength_c * 2
        app = [_likert(sa, rng, l) for l in APP_LEFT]
        car = [_likert(sc, rng, l) for l in CAR_LEFT]
        k = rng.choice([1, 2, 2, 3, 3])
        own = [i for i, s in enumerate(SCENES) if s[0] == field]
        other = [i for i, s in enumerate(SCENES) if s[0] != field]
        picks = set()
        while len(picks) < k:
            picks.add(rng.choice(own) if rng.random() < 0.72 else rng.choice(other))
        main = rng.choice("PUK")
        roles = [main if rng.random() < 0.55 else rng.choice("PUK") for _ in range(3)]
        resp = dict(app=app, car=car, scenes=sorted(picks), roles=roles, tie_pick=field)
        j = judge(resp)
        if j["approach"]["label"] == approach and j["career"]["label"] == career and j["field"] == field:
            return resp, j
    raise RuntimeError("응답 생성 실패")
