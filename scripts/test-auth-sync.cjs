// Offline regression test of the actual TS modules using a fake Supabase client.
// Run: node scripts/test-auth-sync.cjs (requires project devDependency typescript).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript');
const root = path.resolve(__dirname, '..');
function harness() {
  let session = null, cb, inside = false, failSave = false, failRead = false, reads = 0, writes = 0, inFlight = 0, maxFlight = 0;
  const db = new Map(), requests = [], trace = [], timers = new Set(), storage = new Map();
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const delay = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
  const guarded = () => assert(!inside, 'Supabase API called inside auth callback');
  function emit(next, event = 'SIGNED_IN') {
    session = next;
    inside = true;
    try { assert.equal(cb?.(event, next), undefined, 'auth callback must be synchronous'); }
    finally { inside = false; }
  }
  const client = {
    auth: {
      onAuthStateChange: (f) => { cb = f; },
      getSession: async () => { guarded(); return { data: { session }, error: null }; },
      signOut: async () => { emit(null, 'SIGNED_OUT'); return { error: null }; },
    },
    from: (table) => {
      guarded(); assert.equal(table, 'user_state');
      let owner, row;
      const query = {
        select() { return this; }, eq(_k, id) { owner = id; return this; }, abortSignal() { return this; },
        async maybeSingle() { guarded(); reads++; await delay(); return failRead ? { data: null, error: { code: 'READ' } } : { data: db.has(owner) ? { state: clone(db.get(owner)) } : null, error: null }; },
        upsert(v) { row = clone(v); return this; },
        then(resolve, reject) { (async () => { guarded(); writes++; inFlight++; maxFlight = Math.max(maxFlight, inFlight); try { await delay(5); if (failSave) return { error: { code: 'TEST' } }; assert.equal(row.user_id, session?.user.id); db.set(row.user_id, row.state); trace.push('saved'); return { error: null }; } finally { inFlight--; } })().then(resolve, reject); },
      };
      return query;
    },
  };
  const window = { setTimeout(fn, ms) { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; }, clearTimeout(id) { clearTimeout(id); timers.delete(id); } };
  const localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) };
  const ctx = vm.createContext({ window, localStorage, console: { info() {}, error() {} }, Date, AbortSignal, performance, __env: { VITE_SUPABASE_URL: 'https://mock.invalid', VITE_SUPABASE_ANON_KEY: 'public-mock' }, fetch: async (url, opts) => { trace.push('fetch'); const stage = url.split('/').pop(); requests.push({ stage, opts }); const body = JSON.parse(opts.body); assert.equal(opts.headers.Authorization, 'Bearer token-A'); return { ok: true, status: 200, json: async () => stage === 'ai-select' ? { run_id: 'run-1', terms: ['3-1'], view: { courses: [] } } : stage === 'ai-plan' ? { view: { persona: body.persona, semesters: [] } } : { view: { term: body.term } } }; } });
  const cache = new Map();
  function load(file) {
    file = path.resolve(root, file); if (!path.extname(file)) file += '.ts';
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    const text = fs.readFileSync(file, 'utf8').replaceAll('import.meta.env', '__env');
    const code = ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
    const fn = vm.runInContext('(function(require,module,exports){'+code+'\n})', ctx, {filename:file});
    fn((spec) => {
      if (spec === '@supabase/supabase-js') return { createClient: () => client };
      if (spec === 'react') return { useSyncExternalStore() {} };
      if (spec === '../logic/aiPlan') return { buildAiSeniorPlan: () => ({ source:'ai', semesters:[] }), mergeAiPlan: (_old,next) => next };
      return load(path.resolve(path.dirname(file), spec));
    }, mod, mod.exports);
    return mod.exports;
  }
  const store = load('src/state/store.ts');
  const scoring = load('src/logic/scoring.ts');
  const survey = load('src/data/survey.ts');
  const api = load('src/lib/supabase.ts');
  const ai = load('src/lib/aiPlan.ts');
  const sess = (id) => ({ user:{id,email:id+'@example.test',user_metadata:{}}, access_token:'token-'+id, expires_at:Date.now()/1000+3600 });
  const answers = scoring.emptyAnswers();
  for (const it of [...survey.MS_ITEMS, ...survey.JG_ITEMS, survey.TIEBREAK]) answers.bip[it.id]=3;
  answers.scenes=[survey.SCENES[0].id]; for(const q of survey.ROLE_QUESTIONS) answers.roles[q.id]=0;
  assert(scoring.isComplete(answers));
  const progress = { profile:{entryYear:24,grade:3,semester:1}, taken:['course1','course2'], answers, result:scoring.computeResult(answers) };
  const cleanup = () => { for (const id of timers) clearTimeout(id); };
  return { store, api, ai, db, requests, trace, progress, sess, emit, delay, cleanup, setFailSave(v){failSave=v}, setFailRead(v){failRead=v}, stats:()=>({reads,writes,maxFlight}) };
}
(async()=>{
  const h=harness(); const {store,api,ai,db,requests,trace,progress}=h;
  try {
    store.setState({...progress,user:{id:'A'}}); db.set('A',{...store.initialState(),profile:progress.profile});
    api.startSync(); h.emit(h.sess('A'), 'INITIAL_SESSION');
    await api.flushUserState();
    assert.equal(db.get('A').taken.length,2); assert.equal(db.get('A').result.code,progress.result.code);
    assert.equal(h.stats().reads,1); console.log('PASS A: synchronous auth callback, deferred hydration, same-account local progress preserved');
    h.emit(h.sess('A'),'TOKEN_REFRESHED'); await h.delay(10); assert.equal(h.stats().reads,1); console.log('PASS A: token refresh does not rehydrate/overwrite state');
    store.setState({taken:['one']}); const w1=api.flushUserState(); await h.delay(1); store.setState({taken:['one','two','three']}); const w2=api.flushUserState(); await Promise.all([w1,w2]); assert.equal(h.stats().maxFlight,1); assert.equal(db.get('A').taken.length,3); console.log('PASS B: serialized upserts preserve latest state');
    h.setFailSave(true); store.setState({taken:['one','two']}); await assert.rejects(ai.runAiPlan(),e=>e.stage==='save'); assert.equal(requests.length,0); assert(api.getSyncError()); console.log('PASS B/C: failed write reported, AI blocked');
    h.setFailSave(false); trace.length=0; await ai.runAiPlan(); assert.equal(requests.length,4); assert.equal(trace[0],'saved'); assert.equal(api.getSyncError(),null); assert.equal(db.get('A').taken.length,2); assert.equal(store.getState().plan.source,'ai'); console.log('PASS C: successful save precedes select/plan/explain, retry clears error');
    const calls=requests.length; store.setState({answers:store.initialState().answers}); await assert.rejects(ai.runAiPlan({fresh:true}),e=>e.stage==='input'); assert.equal(requests.length,calls); console.log('PASS C: incomplete survey blocks AI');
    db.set('B',{...store.initialState(),taken:['B-only']}); h.emit(h.sess('B')); await h.delay(20); assert.equal(store.getState().user.id,'B'); assert.equal(store.getState().taken[0],'B-only'); await api.flushUserState(); assert.equal(db.get('B').taken.length,1); console.log('PASS A/B: account switch isolates stored data');
    h.emit(null,'SIGNED_OUT'); await h.delay(10); assert.equal(store.getState().user,null); assert.equal(await api.accessToken(),null); console.log('PASS A/C: signout clears account state and denies token');
  } finally { h.cleanup(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
