"""모델 입력 형식(압축). 학습·추론·평가가 같은 함수를 쓴다.

후보 목록을 JSON 대신 한 줄 문자열로 줄여 토큰을 절반 이하로 만든다.
후보 한 줄: code|과목명|분야|rec학기|개설(Y=확인,U=미확인)|pre=선수코드,...
"""
import json
from catalog import COURSES, PREREQ

SYSTEM = """성균관대 소프트웨어학과 학생의 교과목 로드맵을 추천합니다.
입력: student(SW-MBTI 결과·현재 학기·이수 과목), constraints, candidates(추천 가능 과목, 한 줄에 하나).
규칙: candidates의 code만 쓴다. 현재 학기부터 4-2까지 배치한다. rec 학기와 같은 학기(1·2)에만 열리고 rec가 -이면 어느 학기든 된다.
max_total 이하로, 한 학기에 max_per_semester개 이하로 추천한다. pre가 있으면 그 선수과목을 이미 이수했거나 더 이른 학기에 함께 추천해야 한다.
출력은 JSON만: {"track_label":str,"recommendations":[{"rank":int,"course_code":str,"semester":"Y-T","reason":str(25자 이내)}]}"""


def render_user(user):
    st = user["student"]
    s = dict(
        approach=f'{st["approach"]["label"]}{st["approach"]["sum"]:+d}({st["approach"]["clarity"]})',
        career=f'{st["career"]["label"]}{st["career"]["sum"]:+d}({st["career"]["clarity"]})',
        field=st["field"], tags=st["subfield_tags"], roles=st["roles"], semester=st["semester"],
        double_major=st["double_major"],
        completed=[COURSES[c]["name"] for c in st["completed_courses"]])
    lines = []
    for c in user["candidates"]:
        pre = ("|pre=" + ",".join(c["pre"])) if c.get("pre") else ""
        lines.append(f'{c["code"]}|{c["name"]}|{c["field"] or "-"}|{c["rec"]}|{c["open"]}{pre}')
    return ("student=" + json.dumps(s, ensure_ascii=False, separators=(",", ":")) + "\n"
            "constraints=" + json.dumps(user["constraints"], separators=(",", ":")) + "\n"
            "candidates:\n" + "\n".join(lines))


def render_answer(ans):
    return json.dumps(ans, ensure_ascii=False, separators=(",", ":"))
