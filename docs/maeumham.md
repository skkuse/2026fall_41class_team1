# 마음함 백엔드 연동 (2026-12-03)

- 운영 Supabase에 `20261203115937_user_preferences` 적용 완료 (마이그레이션 기록에 같은 버전으로 등록됨). 이 저장소의 SQL 파일은 적용된 내용과 같다 (md5 `21222acf…` 일치, 12/3 확인). SQL Editor에서 다시 실행하지 않는다. `supabase db push` 를 해도 이미 적용된 것으로 건너뛴다.
- `jiwon/integration` 기준 `src/lib`에 두 TS 파일을 추가한다. 별도 웹 저장소에 배포한다면 그 저장소에도 반영해야 한다.
- 실제 DB ID만 저장하며 기존 카탈로그의 UI ID는 임시 호환 맵에서 변환한다. DB 재구축 또는 카탈로그 변경 시 매핑을 재검증한다.
- `courses`, `activity_types`가 먼저 존재해야 한다 (FK). 두 표는 백엔드 브랜치 `kyusung/crawler` 의 SQL 로 만든다. 그래서 이 저장소의 마이그레이션만으로 새 DB 를 처음부터 만들면 이 파일에서 실패한다 (운영 DB 는 이미 있음).

```ts
import { savePreference, removePreference, listPreferences, matchesPreference, canSavePreference } from './lib/preferences';
canSavePreference('activity', 'sw_contest'); // false → 하트를 숨긴다
await savePreference('course', 'os', 'like'); // DB: 9
await savePreference('activity', 'hackathon', 'like'); // DB: ACT_HACK
await savePreference('course', 9, 'pass'); // 미래 DB 직접 조회 방식도 가능
const likes = await listPreferences(); // 채팅 마음함
const reactions = await listPreferences({ includePass: true }); // 기존 화면 하트 복원
const liked = likes.some(row => matchesPreference('course', 'os', row));
await removePreference('course', 'os');
```

## 비교과 주의점

현재 UI는 예시 활동, DB는 활동 유형이다. 위 호환 맵은 유형 단위 의미 매핑 제안이며 팀 확인 필요. 산학협력 자유 주제/기업 과제는 동일 `ACT_INDUSTRY_PROJECT`를 참조하므로 반응이 공유된다. 개별 공고는 지원하지 않는다. `sw_contest`, `ai_intro_comp`, `paper_contest`는 의미가 불명확하여 매핑하지 않았다. `req_intern`, `req_sanhak`은 졸업요건 카드이며 마음함 대상인지 미확정이므로 매핑하지 않았다. 미지원 항목에는 하트를 노출하지 않거나 UI에서 오류를 처리한다. 데이터 손실 방지를 위해 임의 ID를 저장하지 않는다.

## 보안 및 동작

- 현재 인증 세션의 사용자 ID를 사용하며 RLS가 본인 행만 허용한다. Supabase 익명 로그인 세션은 authenticated 역할이므로 본인 행 저장 가능. 계정 전환 시 화면의 목록을 새로 조회해야 한다.
- 실제 비인증 anon 역할은 권한이 없다. 데모 모드는 이 모듈에서 저장하지 않는다.
- 좋아요 취소는 DELETE, like/pass 전환은 UPSERT. 조회 기본값은 like만.
- 버튼 연결/오류 UI/데모 저장은 프론트 담당 범위. AI 프롬프트는 변경하지 않는다.
- 기존 DB PK를 지우거나 재생성하면 FK 때문에 삭제가 제한된다. 카탈로그는 기존 upsert 방식으로 관리한다.
- SQL 테스트에서 CRUD, RLS, FK 검증 통과 (12/3).
- 12/3 검토: 과목 매핑 76/76 을 운영 DB courses 와 이름·분류로 대조해 일치 확인. 활동 매핑 14개는 모두 화면 활동·DB activity_types 에 있음. 단위 테스트 `src/lib/preferences.test.ts` 8개 추가, 전체 테스트 89개·빌드·Edge 타입 검사 통과, PR #4(soojin/fix-auth-sync) 위에서도 통과.
- 아직 안 한 것: 브라우저에서 실제 REST 호출, 화면(하트 버튼·마음함) 연결.
