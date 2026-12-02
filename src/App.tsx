import { useEffect, useSyncExternalStore } from 'react';
import { flushUserState, getSyncError, subscribeSyncError } from './lib/supabase';
import { Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { useApp } from './state/store';
import Intro from './screens/Intro';
import Login from './screens/Login';
import Grade from './screens/Grade';
import Taken from './screens/Taken';
import { SurveyApproach, SurveyCareer } from './screens/SurveyScale';
import SurveyField, { SurveyFieldTie } from './screens/SurveyField';
import SurveyRole from './screens/SurveyRole';
import Analyzing from './screens/Analyzing';
import ResultScreen from './screens/Result';
import CourseGuide from './screens/CourseGuide';
import ActivityGuide from './screens/ActivityGuide';
import SeniorLoading from './screens/SeniorLoading';
import SeniorOverview from './screens/SeniorOverview';
import Chat from './screens/Chat';
import Home, { MyPage, PlanTab } from './screens/Home';

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** 회원가입은 필수: 로그인하지 않았으면 가입·로그인 화면으로 보낸다 */
function Auth({ children }: { children: JSX.Element }) {
  const user = useApp((s) => s.user);
  const { pathname } = useLocation();
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />;
  return children;
}

/** 앞 단계 결과가 없으면 처음으로 보낸다 */
function Need({ result, plan, children }: { result?: boolean; plan?: boolean; children: JSX.Element }) {
  const r = useApp((s) => s.result);
  const p = useApp((s) => s.plan);
  if (result && !r) return <Navigate to="/" replace />;
  if (plan && !p) return <Navigate to="/guide/activities" replace />;
  return children;
}

export default function App() {
  const syncError = useSyncExternalStore(subscribeSyncError, getSyncError);
  const user = useApp((s) => s.user);
  const location = useLocation();
  const navType = useNavigationType();
  // 화면이 바뀔 때마다 새로 그려서 들어오는 모션을 준다. 뒤로 가기는 반대 방향.
  // 선배 개요 → 채팅처럼 View Transition으로 이어 붙이는 이동은 모션을 겹치지 않는다.
  const motion = (location.state as { vt?: boolean } | null)?.vt ? 'route' : navType === 'POP' ? 'route back' : 'route fwd';
  return (
    <div className="app">
      <ScrollTop />
      {syncError && (
        <aside role="alert" style={{ padding: '12px 16px', background: '#fff3e0', color: '#794300', fontSize: 14 }}>
          {syncError}{' '}
          {user && <button className="btn-link" onClick={() => void flushUserState().catch(() => undefined)}>저장 다시 시도</button>}
        </aside>
      )}
      <div key={location.pathname} className={motion}>
      <Routes location={location}>
        <Route path="/" element={<Intro />} />
        <Route path="/intro" element={<Intro replay />} />
        <Route path="/login" element={<Login />} />
        <Route path="/onboard/grade" element={<Auth><Grade /></Auth>} />
        <Route path="/onboard/taken" element={<Auth><Taken /></Auth>} />
        <Route path="/survey/approach" element={<Auth><SurveyApproach /></Auth>} />
        <Route path="/survey/field" element={<Auth><SurveyField /></Auth>} />
        <Route path="/survey/field-tie" element={<Auth><SurveyFieldTie /></Auth>} />
        <Route path="/survey/career" element={<Auth><SurveyCareer /></Auth>} />
        <Route path="/survey/role/:q" element={<Auth><SurveyRole /></Auth>} />
        <Route path="/analyzing" element={<Auth><Analyzing /></Auth>} />
        <Route path="/result" element={<Auth><Need result><ResultScreen /></Need></Auth>} />
        <Route path="/guide/courses" element={<Auth><Need result><CourseGuide /></Need></Auth>} />
        <Route path="/guide/activities" element={<Auth><Need result><ActivityGuide /></Need></Auth>} />
        <Route path="/seniors/loading" element={<Auth><Need result><SeniorLoading /></Need></Auth>} />
        <Route path="/seniors" element={<Auth><Need result plan><SeniorOverview /></Need></Auth>} />
        <Route path="/chat" element={<Auth><Need result plan><Chat /></Need></Auth>} />
        <Route path="/home" element={<Auth><Need result plan><Home /></Need></Auth>} />
        <Route path="/plan" element={<Auth><Need result plan><PlanTab /></Need></Auth>} />
        <Route path="/me" element={<Auth><MyPage /></Auth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </div>
    </div>
  );
}
