"""Supabase 의 courses·course_prerequisites 표를 그대로 JSON 파일로 내보낸다 (깃에 두는 사본).

웹은 아직 Supabase 에서 과목을 직접 읽지 않고, 빌드할 때 깃의 파일을 넣어 쓴다.
그래서 Supabase 완성본(학점·2026-2 개설여부·출처까지 합쳐진 상태)을 이 파일로 깃에 남겨 두고, 웹은 이 파일을 가져간다.
Supabase 를 고친 뒤에는 이 스크립트를 다시 돌려 파일을 갱신한다.

사용법 (backend/crawler 에서)
    export SUPABASE_URL=https://<project-ref>.supabase.co
    export SUPABASE_ANON_KEY=<anon(public) 키>      # 읽기 전용 공개 키. service_role 키는 쓰지 않는다
    python export_supabase.py ../db

- 읽기만 한다. 표는 RLS '누구나 읽기' 정책이라 anon 키로 읽힌다.
- 키는 환경변수로만 받고 파일·깃에 남기지 않는다.
- 결과: <폴더>/supabase_courses.json, <폴더>/supabase_course_prerequisites.json
"""
from __future__ import annotations

import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

TABLES = {
    "courses": ("supabase_courses.json", "id"),
    "course_prerequisites": ("supabase_course_prerequisites.json", "course_id,prereq_course_id"),
}


def fetch(url: str, key: str, table: str, order: str) -> list[dict]:
    req = urllib.request.Request(
        f"{url.rstrip('/')}/rest/v1/{table}?select=*&order={order}",
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def normalize(rows: list[dict]) -> list[dict]:
    """숫자 3.0 → 3 처럼 같은 값이 다르게 적히지 않게 맞춘다 (다시 내보내도 diff 가 안 생기게)."""
    out = []
    for r in rows:
        out.append({k: (int(v) if isinstance(v, float) and v.is_integer() else v) for k, v in r.items()})
    return out


def write(folder: Path, table: str, rows: list[dict], exported_at: str) -> None:
    name, _ = TABLES[table]
    doc = {
        "exported_from": f"Supabase public.{table}",
        "exported_at": exported_at,
        "row_count": len(rows),
        "rows": normalize(rows),
    }
    (folder / name).write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{name}: {len(rows)}행", file=sys.stderr)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("사용법: python export_supabase.py <저장할 폴더>")
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_ANON_KEY")
    if not url or not key:
        sys.exit("SUPABASE_URL, SUPABASE_ANON_KEY 환경변수를 넣어 주세요 (anon 키만)")
    folder = Path(sys.argv[1])
    exported_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    for table, (_, order) in TABLES.items():
        write(folder, table, fetch(url, key, table, order), exported_at)


if __name__ == "__main__":
    main()
