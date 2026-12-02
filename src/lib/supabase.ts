import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import type { SeniorPlan } from '../logic/plan';
import { getState, initialState, migrateLegacyFields, onPersist, setState, type AppState } from '../state/store';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Supabase 설정이 없으면 데모 모드 (브라우저에만 저장, 예시 선배 답변) */
export const LIVE = Boolean(url && anon);
export const supabase: SupabaseClient | null = LIVE ? createClient(url!, anon!, { auth: { persistSession: true, detectSessionInUrl: true } }) : null;
export const FUNCTIONS_URL = LIVE ? `${url}/functions/v1` : '';

// 인증 콜백은 동기적으로 끝내고, DB 작업은 다음 task에서 처리한다.
let currentSession: Session | null = null;
let authKnown = false;
let authEpoch = 0;
let hydratedOwner: string | null = null;
let hydrating: { owner: string; epoch: number; promise: Promise<void> } | null = null;
let started = false;
let revision = 0;
let savedRevision = -1;
let timer: number | undefined;
let retryCount = 0;
let writeTail: Promise<void> = Promise.resolve();
let syncError: string | null = null;
const syncListeners = new Set<() => void>();
export const getSyncError = () => syncError;
export function subscribeSyncError(listener: () => void) {
  syncListeners.add(listener);
  return () => { syncListeners.delete(listener); };
}
function reportSyncError(message: string | null) {
  if (syncError === message) return;
  syncError = message;
  syncListeners.forEach((listener) => listener());
}

function withDeadline<T>(promise: Promise<T>, ms = 10000): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = window.setTimeout(() => reject(new Error('로그인 세션 확인 시간이 초과됐어요. 다시 시도해 주세요.')), ms);
    promise.then((value) => { window.clearTimeout(id); resolve(value); }, (error) => { window.clearTimeout(id); reject(error); });
  });
}

function acceptSession(session: Session | null) {
  const next = session && !session.user.is_anonymous ? session : null;
  const changed = !authKnown || currentSession?.user.id !== next?.user.id;
  currentSession = next;
  authKnown = true;
  if (changed) {
    authEpoch++;
    hydratedOwner = null;
    savedRevision = -1;
    retryCount = 0;
    window.clearTimeout(timer);
  }
  return authEpoch;
}

function assertOwner(owner: string, epoch: number) {
  if (epoch !== authEpoch || currentSession?.user.id !== owner || getState().user?.id !== owner) {
    throw new Error('로그인 계정이 바뀌었어요. 다시 로그인한 뒤 시도해 주세요.');
  }
}

/** getSession은 인증 콜백 밖에서만 호출한다. anon key로 인증 실패를 숨기지 않는다. */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  const owner = getState().user?.id;
  if (!owner || getState().user?.demo) return null;
  // 이미 받은 유효한 토큰을 재사용해 병렬 AI 단계의 세션 잠금 경쟁을 줄인다.
  if (currentSession?.user.id === owner && (currentSession.expires_at ?? 0) > Date.now() / 1000 + 60) return currentSession.access_token;
  const epoch = authEpoch;
  const { data, error } = await withDeadline(supabase.auth.getSession());
  if (error) throw new Error('로그인 세션을 확인하지 못했어요. 다시 로그인해 주세요.');
  if ((epoch !== authEpoch && currentSession?.user.id !== owner) || getState().user?.id !== owner) throw new Error('로그인 계정이 바뀌었어요.');
  if (!data.session || data.session.user.is_anonymous || data.session.user.id !== owner) return null;
  acceptSession(data.session);
  return data.session.access_token;
}

export async function requireAccessToken(): Promise<string> {
  const token = await accessToken();
  if (!token) throw new Error('로그인 세션이 없거나 만료됐어요. 다시 로그인해 주세요.');
  return token;
}

/** 현재 앱은 로그인 필수. 시작 시 익명 세션을 새로 만들지 않는다. */
export async function ensureSession() {
  if (!supabase) return;
  try {
    const epoch = authEpoch;
    const { data, error } = await withDeadline(supabase.auth.getSession());
    if (error) throw error;
    if (epoch !== authEpoch && authKnown) return;
    acceptSession(data.session);
    await reconcileSession(authEpoch);
  } catch {
    reportSyncError('로그인 상태를 확인하지 못했어요. 다시 로그인하거나 새로고침해 주세요.');
  }
}

export async function signInWithGoogle() {
  if (!supabase) {
    setState({ user: { id: 'demo', email: 'demo@skku.edu', name: '데모', demo: true } });
    return;
  }
  const redirectTo = window.location.href.split('#')[0];
  await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, queryParams: { hd: 'skku.edu' } } });
}

export async function signInWithEmail(email: string): Promise<string | null> {
  if (!supabase) {
    setState({ user: { id: 'demo', email, demo: true } });
    return null;
  }
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.href.split('#')[0] } });
  return error ? error.message : null;
}

// ── 이메일 회원가입 · 로그인 ──
// 데모 모드에서는 이 브라우저에만 계정을 둔다 (비밀번호는 SHA-256으로만 보관)
const DEMO_USERS = 'sw-mbti:demo-users';
type DemoUsers = Record<string, { name: string; hash: string; id: string }>;
const readDemo = (): DemoUsers => {
  try {
    return JSON.parse(localStorage.getItem(DEMO_USERS) ?? '{}');
  } catch {
    return {};
  }
};
async function sha(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 성공하면 null, 메일 확인이 필요하면 'confirm', 실패하면 안내 문구 */
export async function signUpWithEmail(name: string, email: string, password: string): Promise<string | null> {
  const key = email.toLowerCase();
  if (!supabase) {
    const users = readDemo();
    if (users[key]) return '이미 가입한 이메일이에요. 로그인해 주세요.';
    const id = `demo-${Math.random().toString(36).slice(2, 10)}`;
    users[key] = { name, hash: await sha(password), id };
    localStorage.setItem(DEMO_USERS, JSON.stringify(users));
    setState({ user: { id, email: key, name, demo: true } });
    return null;
  }
  const { data, error } = await supabase.auth.signUp({ email: key, password, options: { data: { name }, emailRedirectTo: window.location.href.split('#')[0] } });
  if (error) return error.message.includes('registered') ? '이미 가입한 이메일이에요. 로그인해 주세요.' : error.message;
  if (!data.session) return 'confirm';
  acceptSession(data.session);
  try { await reconcileSession(authEpoch); } catch { return '계정 상태를 불러오지 못했어요. 다시 로그인해 주세요.'; }
  return null;
}

export async function signInWithPassword(email: string, password: string): Promise<string | null> {
  const key = email.toLowerCase();
  if (!supabase) {
    const u = readDemo()[key];
    if (!u || u.hash !== (await sha(password))) return '이메일 또는 비밀번호가 맞지 않아요.';
    setState({ user: { id: u.id, email: key, name: u.name, demo: true } });
    return null;
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email: key, password });
  if (error) return '이메일 또는 비밀번호가 맞지 않아요.';
  acceptSession(data.session);
  try { await reconcileSession(authEpoch); } catch { return '계정 상태를 불러오지 못했어요. 다시 로그인해 주세요.'; }
  return null;
}

export async function signOut() {
  if (supabase) {
    // 로그아웃 전에 저장을 시도하되 실패 시에도 로그아웃은 가능해야 한다.
    if (getState().user && !getState().user?.demo) await flushUserState().catch(() => undefined);
    const { error } = await supabase.auth.signOut();
    if (error) { reportSyncError('로그아웃하지 못했어요. 다시 시도해 주세요.'); return; }
    acceptSession(null);
    await reconcileSession(authEpoch);
  } else setState({ user: null });
}

// ── 계정 상태 동기화 ──
function snapshot(s: AppState) {
  const { user: _u, ...rest } = s;
  return rest;
}

/** 같은 계정의 로컬 진행 정보는 오래된 DB 초안으로 덮어쓰지 않는다. */
function hasLocalProgress(s: AppState) {
  return !!(s.profile || s.result || s.plan || s.taken.length || Object.keys(s.answers.bip).length || s.answers.scenes.length || Object.keys(s.answers.roles).length);
}

function reconcileSession(epoch: number): Promise<void> {
  if (!supabase || epoch !== authEpoch) return Promise.resolve();
  const session = currentSession;
  if (!session) {
    if (getState().user && !getState().user?.demo) setState(initialState());
    reportSyncError(null);
    return Promise.resolve();
  }
  const owner = session.user.id;
  if (hydratedOwner === owner && getState().user?.id === owner) return Promise.resolve();
  if (hydrating?.owner === owner && hydrating.epoch === epoch) return hydrating.promise;
  const client = supabase;
  const promise = (async () => {
    const u = session.user;
    const meta = u.user_metadata ?? {};
    const user = { id: owner, email: u.email ?? undefined, name: (meta.name ?? meta.full_name ?? meta.given_name) as string | undefined };
    // 다른 계정의 로컬 자료가 새 계정으로 저장되지 않도록 분리한다.
    if (getState().user?.id !== owner) setState({ ...initialState(), user: null });
    const { data, error } = await client.from('user_state').select('state').eq('user_id', owner).abortSignal(AbortSignal.timeout(10000)).maybeSingle();
    if (epoch !== authEpoch || currentSession?.user.id !== owner) throw new Error('로그인 계정이 바뀌었어요.');
    if (error) throw new Error('저장된 정보를 불러오지 못했어요. 다시 시도해 주세요.');
    const local = getState();
    const remote = data?.state && typeof data.state === 'object' ? migrateLegacyFields(data.state as Partial<AppState>) : null;
    // DB 읽기가 완료될 때까지 자동 upsert를 시작하지 않는다.
    const keepLocal = local.user?.id === owner && hasLocalProgress(local);
    setState(keepLocal ? { user } : { ...initialState(), ...(remote ?? {}), user });
    hydratedOwner = owner;
    savedRevision = -1;
    reportSyncError(null);
    scheduleSave();
  })().catch((error: unknown) => {
    if (epoch === authEpoch) reportSyncError((error as Error).message || '계정 정보를 불러오지 못했어요.');
    throw error;
  }).finally(() => {
    if (hydrating?.epoch === epoch && hydrating.owner === owner) hydrating = null;
  });
  hydrating = { owner, epoch, promise };
  return promise;
}

function scheduleSave(delay = 800) {
  window.clearTimeout(timer);
  if (!supabase || !hydratedOwner || getState().user?.id !== hydratedOwner) return;
  timer = window.setTimeout(() => {
    void flushUserState().catch(() => {
      // 무한 재시도는 하지 않는다. 사용자 입력이나 수동 재시도로 다시 저장 가능.
      if (retryCount < 2) { retryCount++; scheduleSave(1000 * 2 ** retryCount); }
    });
  }, delay);
}

/** 저장을 직렬화하고 최신 snapshot의 성공 응답을 기다린다. 실패는 호출자에게 전달한다. */
export async function flushUserState(): Promise<void> {
  if (!supabase) return;
  const owner = getState().user?.id;
  if (!owner || getState().user?.demo) throw new Error('로그인 후 정보를 저장해 주세요.');
  const startingEpoch = authEpoch;
  try { await requireAccessToken(); } catch (error) {
    if (startingEpoch === authEpoch) reportSyncError((error as Error).message);
    throw error;
  }
  const epoch = authEpoch;
  await reconcileSession(epoch);
  assertOwner(owner, epoch);
  window.clearTimeout(timer);
  const client = supabase;
  const write = writeTail.catch(() => undefined).then(async () => {
    assertOwner(owner, epoch);
    if (hydratedOwner !== owner) throw new Error('계정 정보를 아직 불러오지 못했어요.');
    if (savedRevision === revision) return;
    const version = revision;
    const payload = snapshot(getState());
    const { error } = await client.from('user_state').upsert({ user_id: owner, state: payload, updated_at: new Date().toISOString() }).abortSignal(AbortSignal.timeout(15000));
    assertOwner(owner, epoch);
    if (error) {
      console.error('[state save failed]', error.code);
      throw new Error('입력 정보를 서버에 저장하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.');
    }
    savedRevision = version;
    retryCount = 0;
    reportSyncError(null);
    console.info('[state save success]');
    if (revision !== version) scheduleSave();
  });
  writeTail = write;
  try { await write; }
  catch (error) {
    if (epoch === authEpoch) reportSyncError((error as Error).message || '서버 저장에 실패했어요.');
    throw error;
  }
}

export function startSync() {
  if (!supabase || started) return;
  started = true;
  supabase.auth.onAuthStateChange((_event, session) => {
    const epoch = acceptSession(session);
    // 콜백 안에서 Supabase API/await/setState(persist hook)를 실행하지 않는다.
    window.setTimeout(() => { void reconcileSession(epoch).catch(() => undefined); }, 0);
  });
  onPersist((s) => {
    revision++;
    if (!s.user || s.user.demo || s.user.id !== hydratedOwner) return;
    retryCount = 0;
    scheduleSave();
  });
}

/** 22 저장(export): 최종 플랜을 plans 테이블에 남긴다 */
export async function exportPlan() {
  const s = getState();
  if (!supabase || !s.user || s.user.demo || !s.saved) return;
  await supabase.from('plans').insert({
    user_id: s.user.id,
    type_code: s.result?.code,
    persona: s.saved.persona,
    plan: s.saved.plan,
    changes: s.changes,
    saved_at: s.saved.at,
  });
}

/** 저장한 플랜을 DB에서 다시 불러온다 (선배와 플랜 이야기 다시 시작용). 데모 모드면 null */
export async function loadSavedPlan(): Promise<SeniorPlan | null> {
  const s = getState();
  if (!supabase || !s.user || s.user.demo) return null;
  const { data } = await supabase.from('plans').select('plan').eq('user_id', s.user.id).order('saved_at', { ascending: false }).limit(1).maybeSingle();
  return data?.plan ? migrateLegacyFields(data.plan as SeniorPlan) : null;
}
