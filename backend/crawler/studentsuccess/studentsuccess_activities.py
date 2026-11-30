"""학생성공센터 'SKKU 비교과 가이드'(studentsuccess.oopy.io)에서 비교과 프로그램을 수집하는 도구.

대상 (로그인이 필요 없는 공개 페이지)
    https://studentsuccess.oopy.io/17091056-74bf-806d-8ba8-de94fd3d2466   참여 가능한 프로그램 목록
    robots.txt: 전체 허용(/_private/ 만 제외). sitemap.xml 에는 첫 화면만 있어서 목록을 직접 연다.

동작 방식
- 쿠키·로그인 상태를 저장하지 않는 새 브라우저로 연다. 로그인은 하지 않는다.
- 목록 페이지의 '신청 중인 비교과 프로그램 리스트' 보드에서 '학부' 열의 카드만 읽는다.
  열 안의 'Load more'를 끝까지 누르고, 열 머리칸의 숫자(예: 학부 63)와 모은 개수를 비교해 보고서에 적는다.
  카드는 링크(a 태그)가 아니라서, 카드 속성에 페이지 ID가 있으면 그걸 쓰고 없으면 카드를 하나씩 눌러 이동한 주소를 읽는다.
  (목록 페이지에는 지난 프로그램·달력 등 링크가 800개 넘게 있어서, 열을 가리지 않으면 엉뚱한 페이지까지 연다)
- 상세 페이지를 하나씩 열어 칸(운영기간, 수강신청 상태, 참여대상, 핵심역량, 주관부서,
  신청 시작일·마감일, 원본페이지 링크, 신청방법, 키워드)과 본문을 읽는다. 페이지마다 1.5초 쉰다.
- 칸이 없는 페이지('비교과 프로그램이란?' 같은 안내 페이지)는 건너뛴다.
- 본문은 텍스트로 저장하되, 회의 ID·암호, 화상회의 접속 링크, 이메일·전화번호, 문의·담당자 줄은 지운다.
  이미지는 저장하지 않는다.
- 결과는 out/ 폴더에 저장된다. out/ 은 .gitignore 에 들어 있어 커밋되지 않는다.
  (확인한 뒤 팀에 공유할 파일만 backend/db/ 로 옮긴다)
- 저장 전에 이메일·전화번호·학번(10자리 숫자) 모양이 남아 있는지 한 번 더 검사하고, 있으면 저장하지 않고 멈춘다.

사용법 (backend/crawler/studentsuccess 폴더에서, venv 를 켠 상태로)
    python studentsuccess_activities.py                # 화면 없이 실행
    python studentsuccess_activities.py --show         # 브라우저 창을 보면서 실행
    python studentsuccess_activities.py --limit 3      # 상세 페이지 3개만 열어 보기 (처음 시험용)
    python studentsuccess_activities.py --only <상세 페이지 주소>   # 한 페이지만 읽어 결과를 화면에 보여 주기 (구조 확인용)
    python studentsuccess_activities.py --debug-page   # 첫 상세 페이지의 화면 글자를 out/debug_page.txt 로 저장 (구조 확인용)
    python studentsuccess_activities.py --all-links    # 열을 가리지 않고 모든 링크를 여는 예전 방식 (열을 못 찾을 때만)

결과
    out/activities_undergrad.csv / .json   학부생 대상 + '완료' 아님 + 마감 안 지난 것 (AI팀에 넘길 후보)
    out/activities_all.json                칸을 읽은 모든 상세 페이지 (대학원·완료 포함, 확인용)
    out/activities_report.txt              모은 주소 수, 건너뛴 페이지, 참여대상·상태별 개수, 지운 본문 줄 수
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from datetime import date, datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

LIST_URL = "https://studentsuccess.oopy.io/17091056-74bf-806d-8ba8-de94fd3d2466"
SITE = "https://studentsuccess.oopy.io"
SOURCE = "학생성공센터 SKKU 비교과 가이드"
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))   # backend/crawler/privacy.py
from privacy import PRIVACY_PATTERNS, privacy_check  # noqa: E402  개인정보 검사 (공용)
OUT_DIR = HERE / "out"

# 상세 페이지의 칸 이름 → 저장할 칸 이름
LABELS = {
    "운영기간": "period",
    "수강신청 상태": "status",
    "참여대상": "audience",
    "핵심역량": "competencies",
    "주관부서": "department",
    "신청 시작일": "apply_start",
    "신청 마감일": "apply_end",
    "원본페이지 링크": "source_url",
    "신청방법": "apply_url",
    "키워드": "keywords",
}
EXTRA_LABELS = ["생성 일시", "상세 정보 보기"]      # 읽지는 않지만 본문 시작 위치를 찾을 때 쓴다
COLUMNS = ["activity_id", "title", "category", *LABELS.values(), "body", "page_url", "source", "collected_at"]
KEEP_STATUS = {"진행 중", "시작 전"}
PAGE_ID_RE = re.compile(r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{32})")
MORE_RE = re.compile(r"^\s*(\d+\s*개\s*)?(더\s*보기|더\s*불러오기|Load\s*more|Show\s*more)\s*$", re.I)
FOOTER_MARKERS = ("COPYRIGHT", "Copyright", "ALL RIGHTS RESERVED", "Powered by oopy")
UI_TAIL = {"TOP", "Today", "맨 위로", "목차"}             # 본문 끝에 붙는 화면 버튼 글자
MEETING_RE = re.compile(r"(zoom\.us/|webex\.com/|meet\.google\.com/|teams\.microsoft\.com/l/meetup)", re.I)
REGISTER_RE = re.compile(r"/(webinar|meeting)/register", re.I)     # 화상회의 '신청서' 링크는 접속 정보가 아니라서 남긴다
# 제목 앞 대괄호 중 분류로 쓰는 것만 category 로 읽는다 (나머지는 [학생성공센터] 같은 부서·날짜 표시)
KNOWN_CATEGORIES = {"행사/세미나", "채용/모집", "장학", "학사", "취업", "입학", "창업", "공모전", "봉사"}
# 본문에서 '■ 문의' 처럼 연락처 제목만 있는 줄: 이 줄과 바로 아래 담당자·번호 줄(빈 줄 전까지, 최대 3줄)을 지운다
CONTACT_HEADER_RE = re.compile(r"^\s*[-·•※*■□◎○●▶▣☞★\d.)]*\s*(문의(처)?|담당자?|연락처|Contact)(\s*(및\s*안내|처))?\s*[:：]?\s*$", re.I)
CONTACT_OMITTED = "(연락처 생략 - 원본페이지 링크 참고)"

# 본문에서 지울 줄: 화상회의 접속 정보, 연락처, 문의·담당자
DROP_LINE_RES = [
    re.compile(r"(회의\s*ID|미팅\s*ID|Meeting\s*ID|암호|비밀번호|패스워드|passcode|password|\bPW\b)", re.I),
    re.compile(r"(zoom\.us/(j|w|launch|my)/|webex\.com/meet|meet\.google\.com/|pwd=)", re.I),
    re.compile(r"^\s*[-·•※*■□◎○●▶▣☞★]?\s*(문의(처)?|담당자?|연락처|Contact)\s*[:：]", re.I),   # '문의: 홍길동 …'
    re.compile(r"\(?\b0\d{1,2}\)?[\s.-]?\d{3,4}[\s.-]\d{4}\b"),     # 02-760-0000, 031)290-0000, 010 0000 0000
    re.compile(r"\+82[\s.-]?\(?0?\d{1,2}\)?[\s.-]?\d{3,4}[\s.-]?\d{4}"),  # +82-10-0000-0000
    re.compile(r"\b01[016789]\d{7,8}\b"),                            # 01000000000
    *PRIVACY_PATTERNS.values(),
]

# 상세 페이지에서 칸 이름(라벨) 옆의 값을 읽는다.
# 라벨 글자만 들어 있는 가장 안쪽 요소를 찾고, 그 요소(또는 부모)의 바로 다음 형제 요소를 값으로 본다.
# 값 안의 가장 안쪽 요소 글자를 하나씩 모아서, '학부' '대학원' 처럼 여러 개인 값을 나눠 읽는다.
EXTRACT_JS = r"""
(labels) => {
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const leaves = [...document.querySelectorAll('body *')].filter(e => e.children.length === 0);
  const isLabel = t => labels.includes(clean(t));
  const out = {};
  for (const label of labels) {
    const el = leaves.find(e => clean(e.textContent) === label);
    if (!el) continue;
    let value = null;
    for (let node = el, i = 0; node && i < 4; node = node.parentElement, i++) {
      const sib = node.nextElementSibling;
      if (sib) { value = sib; break; }
    }
    if (!value) { out[label] = {texts: [], hrefs: []}; continue; }
    const parts = [...value.querySelectorAll('*')].filter(e => e.children.length === 0)
      .map(e => clean(e.textContent)).filter(Boolean);
    if (!parts.length && clean(value.textContent)) parts.push(clean(value.textContent));
    // 값 칸이 비어 있어 옆 칸의 라벨을 잘못 집은 경우는 빈 값으로 둔다
    if (parts.some(isLabel)) { out[label] = {texts: [], hrefs: []}; continue; }
    const hrefs = [...value.querySelectorAll('a[href]')].map(a => a.href);
    out[label] = {texts: [...new Set(parts)], hrefs: [...new Set(hrefs)]};
  }
  const h1 = document.querySelector('h1');
  return {fields: out, title: clean(h1 ? h1.textContent : document.title), text: document.body.innerText};
}
"""

LINKS_JS = "() => [...document.querySelectorAll('a[href]')].map(a => a.href)"

# 보드(칸반)의 한 열(예: '학부')에서 카드를 찾는다. 이 사이트의 카드는 링크(a 태그)가 아니라 누르면 이동하는 상자다.
# 실제 구조(debug_board 로 확인): 열 .notion-board-group 안에 카드 .notion-collection-item[data-block-id] 와
# button[aria-label="Load more"] 가 있다. data-block-id 가 곧 상세 페이지 ID 라서 누르지 않고 주소를 만든다.
# 아래 1)~4)는 이 구조가 바뀌었을 때 쓰는 예비 방법이다.
# 1) 글자가 정확히 '학부'인 요소에서 폭 150px 이상이 될 때까지 부모로 올라가 그 열의 머리칸을 정한다.
# 2) 머리칸 아래, 같은 x 범위에 있는 'Load more' 버튼을 찾고, 그 버튼에서 위로 올라가 폭이 머리칸의 1.5배를 넘지 않는
#    가장 큰 요소를 '열'로 본다. (버튼이 없으면 머리칸 바로 아래 지점의 요소에서 같은 방법으로 찾는다)
# 3) 열 안에서 마우스 모양이 손가락(cursor: pointer)이고 폭이 열의 60% 이상인 가장 바깥 요소를 카드로 본다.
# 4) 카드 안 속성값에 노션 페이지 ID(32자리 16진수) 모양이 있으면 그걸로 주소를 만든다. 없으면 파이썬 쪽에서 눌러 본다.
# click_more 가 true 면 열 안의 'Load more' 를 누른다.
CARDS_JS = r"""
([group, clickMore]) => {
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const isMore = e => e.children.length === 0 && clean(e.textContent).length <= 20 && /(더\s*보기|더\s*불러오기|Load\s*more|Show\s*more)/i.test(clean(e.textContent));
  const ID_RE = /([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})/i;
  const all = [...document.querySelectorAll('body *')];
  const heads = all.filter(e => e.children.length === 0 && clean(e.textContent) === group);
  const mores = all.filter(isMore);
  for (const h of heads) {
    let cell = h;
    while (cell.parentElement && cell.getBoundingClientRect().width < 150) cell = cell.parentElement;
    const hr = cell.getBoundingClientRect();
    const m = clean(cell.textContent).match(new RegExp(group + '\\s*(\\d+)'));
    if (!m) continue;                                   // 숫자가 붙은 머리칸(예: '학부 63')만 본다
    const inCol = e => { const r = e.getBoundingClientRect(); const cx = r.left + r.width / 2; return r.width > 0 && cx >= hr.left && cx <= hr.right && r.top >= hr.bottom - 2; };
    // (A) 노션 보드 구조(확인됨, 2026-12-01): 열 = .notion-board-group, 카드 = .notion-collection-item[data-block-id],
    //     버튼 = button[aria-label="Load more"]. 머리칸과 x 위치가 같고 바로 아래 있는 열을 고른다.
    const bg = [...document.querySelectorAll('.notion-board-group')].filter(inCol)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    if (bg) {
      const items = [...bg.querySelectorAll('.notion-collection-item[data-block-id]')];
      const btn = bg.querySelector('button[aria-label="Load more"]') || [...bg.querySelectorAll('*')].find(isMore);
      const out = items.map((c, i) => {
        c.setAttribute('data-kz-card', String(i));
        return {title: clean(c.innerText).slice(0, 150), ids: [c.getAttribute('data-block-id').replace(/-/g, '').toLowerCase()], href: ''};
      });
      document.querySelectorAll('[data-kz-more]').forEach(e => e.removeAttribute('data-kz-more'));
      if (btn) (btn.closest('button,[role=button]') || btn).setAttribute('data-kz-more', '1');   // 파이썬 쪽에서 진짜 마우스로 누른다
      let clicked = false;
      if (clickMore && btn) { (btn.closest('button,[role=button]') || btn).click(); clicked = true; }
      return {count: Number(m[1]), cards: out, more: !!btn, clicked};
    }
    // (B) 구조가 바뀌었을 때를 위한 예비 방법: Load more 버튼과 손가락 커서로 찾는다.
    const more = mores.filter(inCol).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0] || null;
    let start = more;
    if (!start) {
      const x = hr.left + hr.width / 2, y = hr.bottom + 40;
      start = (y > 0 && y < innerHeight) ? document.elementFromPoint(x, y) : null;
    }
    if (!start) return {count: Number(m[1]), cards: [], more: false, need_scroll: hr.bottom + scrollY};
    let col = start;
    while (col.parentElement && col.parentElement.getBoundingClientRect().width < hr.width * 1.5) col = col.parentElement;
    const cw = col.getBoundingClientRect().width;
    const ptr = [...col.querySelectorAll('*')].filter(e => {
      const r = e.getBoundingClientRect();
      return r.width >= cw * 0.6 && r.height >= 20 && getComputedStyle(e).cursor === 'pointer'
        && clean(e.innerText).length >= 4 && !(more && e.contains(more)) && !isMore(e);
    });
    const cards = ptr.filter(e => !ptr.some(o => o !== e && o.contains(e)));
    const out = cards.map((c, i) => {
      c.setAttribute('data-kz-card', String(i));
      const ids = new Set();
      const holder = c.closest('[data-block-id]');
      for (const el of [...(holder ? [holder] : []), c, ...c.querySelectorAll('*')]) for (const a of el.attributes) { const mm = (a.value || '').match(ID_RE); if (mm) ids.add(mm[1].replace(/-/g, '').toLowerCase()); }
      const a = c.closest('a[href]') || c.querySelector('a[href]');
      return {title: clean(c.innerText).slice(0, 150), ids: [...ids], href: a ? a.href : ''};
    });
    document.querySelectorAll('[data-kz-more]').forEach(e => e.removeAttribute('data-kz-more'));
    if (more) (more.closest('button,[role=button]') || more.parentElement || more).setAttribute('data-kz-more', '1');
    let clicked = false;
    if (clickMore && more) { (more.closest('button,[role=button]') || more.parentElement || more).click(); clicked = true; }
    return {count: Number(m[1]), cards: out, more: !!more, clicked};
  }
  return null;
}
"""


def page_id(url: str) -> str | None:
    if not url.startswith(SITE):
        return None
    m = PAGE_ID_RE.search(url.split("?")[0].split("#")[0])
    return m.group(1).replace("-", "") if m else None


def collect_links(page, list_url: str, pause: float) -> dict[str, str]:
    """목록 페이지에서 '더보기'를 끝까지 누르고 상세 페이지 주소를 모은다. {page_id: url}"""
    page.goto(list_url, wait_until="networkidle")
    links: dict[str, str] = {}
    self_id = page_id(list_url)
    stable = 0
    for _ in range(60):                       # 무한히 누르지 않도록 최대 60번
        for href in page.evaluate(LINKS_JS):
            pid = page_id(href)
            if pid and pid != self_id:
                links.setdefault(pid, href.split("?")[0].split("#")[0])
        page.mouse.wheel(0, 20000)
        clicked = 0
        buttons = page.get_by_text(MORE_RE)
        for i in range(buttons.count()):
            b = buttons.nth(i)
            try:
                if b.is_visible():
                    b.click(timeout=3000)
                    clicked += 1
                    page.wait_for_timeout(int(pause * 1000))
            except Exception:
                pass
        before = len(links)
        for href in page.evaluate(LINKS_JS):
            pid = page_id(href)
            if pid and pid != self_id:
                links.setdefault(pid, href.split("?")[0].split("#")[0])
        stable = stable + 1 if (clicked == 0 and len(links) == before) else 0
        if stable >= 2:
            break
        page.wait_for_timeout(500)
    return links


# 구조 확인용: '학부' 머리칸 후보들과, 그 아래 'Load more' 버튼이 들어 있는 열의 HTML 을 꺼낸다.
# (script·style·svg 는 빼고, 글자는 카드 제목처럼 공개된 것만 있다)
DEBUG_BOARD_JS = r"""
([group]) => {
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const box = e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)]; };
  const heads = [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && clean(e.textContent) === group);
  const mores = [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && /Load\s*more|더\s*보기/i.test(clean(e.textContent)) && clean(e.textContent).length <= 20);
  const info = {heads: heads.map(h => { let c = h; while (c.parentElement && c.getBoundingClientRect().width < 150) c = c.parentElement; return {text: clean(c.textContent).slice(0, 40), box: box(c), tag: c.tagName, cls: c.className && String(c.className).slice(0, 80)}; }),
                mores: mores.map(m => ({text: clean(m.textContent), box: box(m), tag: m.tagName, parentTag: m.parentElement.tagName, cls: String(m.parentElement.className).slice(0, 80)}))};
  let html = '';
  if (heads.length && mores.length) {
    let c = heads[0]; while (c.parentElement && c.getBoundingClientRect().width < 150) c = c.parentElement;
    const hl = c.getBoundingClientRect().left, hr = c.getBoundingClientRect().right;
    const m = mores.find(m => { const r = m.getBoundingClientRect(); const cx = r.left + r.width / 2; return cx >= hl && cx <= hr; }) || mores[0];
    let col = m;
    while (col.parentElement && col.parentElement.getBoundingClientRect().width < (hr - hl) * 1.5) col = col.parentElement;
    const copy = col.cloneNode(true);
    copy.querySelectorAll('script,style,svg,img').forEach(e => e.remove());
    html = copy.outerHTML.slice(0, 60000);
    info.column = {box: box(col), tag: col.tagName, cls: String(col.className).slice(0, 80), anchors: col.querySelectorAll('a[href]').length, children: col.children.length};
  }
  return {info, html};
}
"""


def _cards(page, group: str, click_more: bool):
    return page.evaluate(CARDS_JS, [group, click_more])


def expand_column(page, group: str, pause: float, want: int | None = None):
    """열 안의 'Load more' 를 눌러 카드를 늘린다. want 개 이상이 되거나 버튼이 없어질 때까지. 마지막 결과를 돌려준다."""
    res = None
    for _ in range(30):
        res = _cards(page, group, False)
        if res is None or (not res["cards"] and res.get("need_scroll") is not None):
            page.mouse.wheel(0, 600)                    # 보드가 화면 밖이면 조금 내려서 다시 찾는다
            page.wait_for_timeout(int(pause * 1000))
            continue
        target = want if want is not None else res["count"]
        if len(res["cards"]) >= target or not res["more"]:
            return res
        before = len(res["cards"])
        try:                                            # Load more 를 진짜 마우스로 누르기 (화면에 보이게 스크롤한 뒤)
            btn = page.locator('[data-kz-more="1"]').first
            btn.scroll_into_view_if_needed(timeout=5000)
            btn.click(timeout=5000)
        except Exception:
            _cards(page, group, True)                   # 안 되면 스크립트로 누르기
        for _ in range(20):                             # 최대 6초: 카드가 늘어날 때까지 기다린다
            page.wait_for_timeout(300)
            now = _cards(page, group, False)
            if now and len(now["cards"]) > before:
                break
        page.wait_for_timeout(int(pause * 1000))
    return res


def click_card_url(page, title: str, list_url: str, pause: float) -> str:
    """제목이 같은 카드를 눌러서 이동한 주소를 알아낸다. 새 탭으로 열리면 그 탭 주소를 읽고 닫는다."""
    js = """(t) => { const c = [...document.querySelectorAll('[data-kz-card]')].find(e => (e.innerText || '').replace(/\\s+/g, ' ').trim().startsWith(t.slice(0, 60)));
                     if (!c) return false; c.scrollIntoView({block: 'center'}); c.click(); return true; }"""
    ctx = page.context
    new_pages = []

    def on_page(p):
        new_pages.append(p)

    ctx.on("page", on_page)
    try:
        if not page.evaluate(js, title):
            return ""
        for _ in range(40):                     # 최대 8초: 같은 창에서 이동했는지, 새 탭이 열렸는지 확인
            page.wait_for_timeout(200)
            if new_pages:
                p = new_pages[-1]
                p.wait_for_load_state()
                url = p.url
                p.close()
                return url
            if page.url.split("#")[0] != list_url:
                return page.url
        return ""
    finally:
        ctx.remove_listener("page", on_page)


def collect_column_links(page, list_url: str, group: str, others: list[str], pause: float):
    """보드의 한 열(예: '학부')에서 카드 주소를 모은다. ({page_id: url}, 머리칸 숫자, 카드 제목 {page_id: title})"""
    page.goto(list_url, wait_until="networkidle")
    res = expand_column(page, group, pause)
    if not res:
        return {}, None, {}
    expected, cards = res["count"], res["cards"]
    print(f"  학부 열 카드 {len(cards)}개 찾음 (머리칸 숫자 {expected})")
    links, titles, need_click = {}, {}, []
    for c in cards:
        pid = page_id(c["href"]) if c["href"] else None
        pid = pid or (c["ids"][0] if len(c["ids"]) == 1 else None)
        if pid:
            links.setdefault(pid, f"{SITE}/{pid[:8]}-{pid[8:12]}-{pid[12:16]}-{pid[16:20]}-{pid[20:]}")   # 사이트 주소 모양(8-4-4-4-12)
            titles[pid] = c["title"]
        else:
            need_click.append(c["title"])
    if need_click:
        print(f"  카드 안에 주소가 없어 {len(need_click)}개를 하나씩 눌러서 주소를 확인합니다 (몇 분 걸림)")
    for i, title in enumerate(need_click):
        page.goto(list_url, wait_until="networkidle")
        expand_column(page, group, pause, want=len(cards))
        url = click_card_url(page, title, list_url, pause)
        pid = page_id(url) if url else None
        if pid:
            links.setdefault(pid, url.split("?")[0].split("#")[0])
            titles[pid] = title
        print(f"    [{i + 1}/{len(need_click)}] {'OK ' if pid else '실패'} {title[:40]}")
        page.wait_for_timeout(int(pause * 1000))
    return links, expected, titles


def to_date(s: str) -> str:
    """'2026년 11월 25일' → '2026-11-25'. 모양이 다르면 원문 그대로."""
    m = re.search(r"(\d{4})\s*[년./-]\s*(\d{1,2})\s*[월./-]\s*(\d{1,2})", s or "")
    return f"{int(m[1]):04d}-{int(m[2]):02d}-{int(m[3]):02d}" if m else (s or "")


def clean_body(text: str, field_texts: list[str]) -> tuple[str, int]:
    """페이지 글자에서 칸 영역 뒤의 본문만 남기고, 지워야 할 줄을 지운다. (본문, 지운 줄 수)"""
    lines = [ln.strip() for ln in text.splitlines()]
    markers = set(LABELS) | set(EXTRA_LABELS) | {t for t in field_texts if t}
    # 칸 이름·값이 처음 나온 위치 중 가장 뒤 = 칸 영역의 끝. (본문에 신청 링크가 다시 나와도 그 뒤로 밀리지 않게 '처음' 위치만 본다)
    first: dict[str, int] = {}
    for i, ln in enumerate(lines[:150]):
        if ln in markers:
            first.setdefault(ln, i)
    start = max(first.values(), default=-1) + 1
    body, dropped, skip = [], 0, 0
    field_set = {t for t in field_texts if t}
    for ln in lines[start:]:
        if any(m in ln for m in FOOTER_MARKERS):
            break
        if not body and ln in field_set:        # 본문 맨 앞에 붙은 키워드 태그 글자(예: '글로벌')
            continue
        if skip:
            if not ln or ln.startswith(("■", "□", "▣", "◎", "○", "[", "※")):
                skip = 0
            else:
                skip -= 1
                dropped += 1
                continue
        if CONTACT_HEADER_RE.match(ln):
            skip = 3
            dropped += 1
            continue
        if any(p.search(ln) for p in DROP_LINE_RES):
            dropped += 1
            continue
        body.append(ln)
    while body and (not body[-1] or body[-1] in UI_TAIL or body[-1].isdigit()):
        body.pop()                              # 'Today', '3', 'TOP' 같은 화면 버튼 글자 지우기
    out = re.sub(r"\n{3,}", "\n\n", "\n".join(body)).strip()
    return out, dropped


def sanitize_field(value: str) -> str:
    """칸 값에 이메일·전화번호·학번 모양이나 화상회의 링크가 있으면 값을 지운다(본문 줄 지우기와 같은 기준)."""
    if any(p.search(value) for p in PRIVACY_PATTERNS.values()) or value.lower().startswith("mailto:"):
        return CONTACT_OMITTED
    if MEETING_RE.search(value) and not REGISTER_RE.search(value):
        return "(화상회의 링크 생략 - 원본페이지 링크 참고)"
    return value


def tidy_apply(value: str) -> str:
    """신청방법 칸에 링크 대신 글이 적혀 있으면, 사이트가 그 글을 가짜 주소로 바꿔 둔 것을 다시 글로 되돌린다.
    예) https://studentsuccess.oopy.io/%EC%B1%8C… → '챌린지스퀘어 → 비교과 프로그램 → 수강신청 → …'"""
    from urllib.parse import unquote
    if value.startswith(SITE + "/") and not page_id(value):
        return unquote(value[len(SITE) + 1:]).strip()
    m = re.match(r"^https?://(.+)$", value)
    if m and re.search(r"[가-힣\s]", m[1].split("/")[0]):   # 'http://챌린지스퀘어 → …' 처럼 주소가 아닌 글
        return m[1].strip()
    return value


def parse_detail(page, url: str, collected_at: str) -> tuple[dict | None, int]:
    page.goto(url, wait_until="networkidle")
    data = page.evaluate(EXTRACT_JS, list(LABELS) + EXTRA_LABELS)
    f = data["fields"]
    if not any(label in f for label in ("참여대상", "신청 마감일", "수강신청 상태")):
        return None, 0                         # 비교과 상세 페이지가 아님 (안내 페이지 등)
    row = {c: "" for c in COLUMNS}
    for label, col in LABELS.items():
        v = f.get(label, {"texts": [], "hrefs": []})
        if col in ("source_url", "apply_url"):
            row[col] = (v["hrefs"] or v["texts"] or [""])[0]
        else:
            row[col] = "; ".join(v["texts"])
    row["apply_url"] = tidy_apply(row["apply_url"]) if row["apply_url"] else ""
    for col in LABELS.values():
        row[col] = sanitize_field(row[col]) if row[col] else ""
    row["apply_start"], row["apply_end"] = to_date(row["apply_start"]), to_date(row["apply_end"])
    row["status"] = row["status"].replace("●", "").strip()
    row["title"] = data["title"]
    m = re.match(r"^\s*\[([^\]]+)\]", row["title"])
    row["category"] = m[1].strip() if m and m[1].strip() in KNOWN_CATEGORIES else ""
    all_texts = [t for v in f.values() for t in v["texts"]] + [data["title"]]
    row["body"], dropped = clean_body(data["text"], all_texts)
    row["activity_id"] = page_id(url) or ""
    row["page_url"], row["source"], row["collected_at"] = url, SOURCE, collected_at
    return row, dropped


def keep_for_undergrad(r: dict, today: str) -> bool:
    audience = [a.strip() for a in r["audience"].split(";")]
    not_expired = not re.match(r"\d{4}-\d{2}-\d{2}$", r["apply_end"]) or r["apply_end"] >= today
    return "학부" in audience and r["status"] in KEEP_STATUS and not_expired


def save_csv(path: Path, rows: list[dict]):
    with path.open("w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(rows)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--url", default=LIST_URL, help="목록 페이지 주소")
    ap.add_argument("--show", action="store_true", help="브라우저 창을 띄워서 실행")
    ap.add_argument("--limit", type=int, default=0, help="상세 페이지를 이 개수만 열기 (0 = 전부)")
    ap.add_argument("--pause", type=float, default=1.5, help="페이지 사이에 쉬는 초")
    ap.add_argument("--debug-page", action="store_true", help="첫 상세 페이지 글자를 out/debug_page.txt 로 저장")
    ap.add_argument("--browser", default="", help="크롬 실행 파일 경로 (playwright 브라우저 대신 쓸 때)")
    ap.add_argument("--group", default="학부", help="보드에서 읽을 열 이름 (기본: 학부)")
    ap.add_argument("--all-links", action="store_true", help="열을 가리지 않고 목록 페이지의 모든 링크를 열기 (예전 방식)")
    ap.add_argument("--only", default="", help="상세 페이지 하나만 읽어서 결과를 화면에 보여 주기 (구조 확인용)")
    ap.add_argument("--debug-board", action="store_true", help="목록 보드의 '학부' 열 구조를 out/debug_board.html·.json 으로 저장 (구조 확인용)")
    args = ap.parse_args()

    OUT_DIR.mkdir(exist_ok=True)
    collected_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    today = date.today().isoformat()
    rows, skipped, dropped_total = [], [], 0

    with sync_playwright() as p:
        launch = {"headless": not args.show}
        if args.browser:
            launch["executable_path"] = args.browser
        browser = p.chromium.launch(**launch)
        page = browser.new_context().new_page()     # 쿠키·로그인 상태를 저장하지 않는 새 창
        if args.only:
            row, dropped = parse_detail(page, args.only, collected_at)
            (OUT_DIR / "debug_page.txt").write_text(page.evaluate("() => document.body.innerText"), encoding="utf-8")
            browser.close()
            if row is None:
                print("이 페이지에서 비교과 칸(참여대상·신청 마감일·수강신청 상태)을 찾지 못했습니다. out/debug_page.txt 를 확인해 주세요.")
            else:
                shown = {k: (v[:300] + " …") if k == "body" and len(v) > 300 else v for k, v in row.items()}
                print(json.dumps(shown, ensure_ascii=False, indent=2))
                print(f"본문에서 지운 줄: {dropped}")
            print("out/debug_page.txt 저장 (공유 전에 개인정보가 없는지 확인해 주세요)")
            return
        if args.debug_board:
            page.goto(args.url, wait_until="networkidle")
            res = page.evaluate(DEBUG_BOARD_JS, [args.group])
            browser.close()
            (OUT_DIR / "debug_board.html").write_text(res["html"], encoding="utf-8")
            (OUT_DIR / "debug_board.json").write_text(json.dumps(res["info"], ensure_ascii=False, indent=2), encoding="utf-8")
            print(json.dumps(res["info"], ensure_ascii=False, indent=2)[:3000])
            print("out/debug_board.html · debug_board.json 저장")
            return
        expected = None
        if args.all_links:
            links = collect_links(page, args.url, args.pause)
        else:
            others = [g for g in ("학부", "대학원", "외국인") if g != args.group]
            links, expected, _titles = collect_column_links(page, args.url, args.group, others, args.pause)
        print(f"목록에서 찾은 페이지 주소: {len(links)}개" + (f" (보드 '{args.group}' 머리칸 숫자: {expected})" if expected else ""))
        if not links:
            print("주소를 하나도 못 찾았습니다. --show 로 화면을 보거나 --all-links 로 다시 해 보세요.")
        elif expected and len(links) < expected:
            print(f"  ! 머리칸 숫자({expected})보다 {expected - len(links)}개 적습니다. 열 맨 아래의 버튼 글자를 확인해 주세요 (--show 로 볼 수 있음).")
        targets = list(links.values())[: args.limit or None]
        for i, url in enumerate(targets, 1):
            try:
                row, dropped = parse_detail(page, url, collected_at)
            except Exception as e:                   # 한 페이지가 실패해도 나머지는 계속
                skipped.append(f"{url} (오류 {e.__class__.__name__})")
                continue
            if args.debug_page and i == 1:
                (OUT_DIR / "debug_page.txt").write_text(page.evaluate("() => document.body.innerText"), encoding="utf-8")
                print("out/debug_page.txt 저장 (공유 전에 개인정보가 없는지 확인해 주세요)")
            if row is None:
                skipped.append(f"{url} (비교과 칸 없음)")
            else:
                rows.append(row)
                dropped_total += dropped
                print(f"  [{i}/{len(targets)}] {row['status'] or '-'} | {row['audience'] or '-'} | {row['title'][:40]}")
            page.wait_for_timeout(int(args.pause * 1000))
        browser.close()

    hits = privacy_check(rows, code_col="activity_id", name_col="title")
    if hits:
        print("개인정보로 보이는 값이 남아 있어 저장하지 않았습니다. 위치:")
        print("\n".join("  - " + h for h in hits[:30]))
        sys.exit(1)

    undergrad = [r for r in rows if keep_for_undergrad(r, today)]
    save_csv(OUT_DIR / "activities_undergrad.csv", undergrad)
    (OUT_DIR / "activities_undergrad.json").write_text(json.dumps(undergrad, ensure_ascii=False, indent=2), encoding="utf-8")
    (OUT_DIR / "activities_all.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")

    def count(col):
        c: dict[str, int] = {}
        for r in rows:
            for v in (r[col].split("; ") if r[col] else ["(빈칸)"]):
                c[v] = c.get(v, 0) + 1
        return ", ".join(f"{k} {n}" for k, n in sorted(c.items(), key=lambda x: -x[1]))

    empty = {col: sum(1 for r in rows if not r[col]) for col in COLUMNS}
    report = [
        f"수집 시각: {collected_at}",
        f"목록 주소: {args.url}",
        f"찾은 페이지 주소: {len(links)}" + (f" (보드 머리칸 숫자 {expected})" if expected else "") + f" / 연 페이지: {len(targets)}",
        f"칸을 읽은 비교과: {len(rows)} / 학부 대상·진행 중·마감 전: {len(undergrad)}",
        f"참여대상: {count('audience')}",
        f"수강신청 상태: {count('status')}",
        f"본문에서 지운 줄(접속 정보·연락처 등): {dropped_total}",
        "빈 칸 개수: " + ", ".join(f"{k} {v}" for k, v in empty.items() if v),
        f"건너뛴 페이지 {len(skipped)}개:",
        *("  - " + s for s in skipped),
    ]
    (OUT_DIR / "activities_report.txt").write_text("\n".join(report) + "\n", encoding="utf-8")
    print("\n".join(report[:8]))
    if skipped:
        print(f"건너뛴 페이지 {len(skipped)}개 (앞의 5개):")
        print("\n".join("  - " + x for x in skipped[:5]))
    print(f"저장: {OUT_DIR}/activities_undergrad.csv · .json, activities_all.json, activities_report.txt")


if __name__ == "__main__":
    main()
