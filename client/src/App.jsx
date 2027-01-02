import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Routes, Route, Link, NavLink, Navigate, useNavigate, useLocation } from 'react-router';
import { ApiError, getMe, login, recordUsage } from './api.js';
import { clearImports } from './sharing.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Graduation from './pages/Graduation.jsx';
import Academic from './pages/Academic.jsx';
import Courses from './pages/Courses.jsx';
import PublicRoadmaps from './pages/PublicRoadmaps.jsx';
import MyRoadmaps from './pages/MyRoadmaps.jsx';
import MyPage from './pages/MyPage.jsx';
import RoadmapEditor from './pages/RoadmapEditor.jsx';
import NotFound from './pages/NotFound.jsx';
import TrackExplore from './pages/TrackExplore.jsx';
import TrackDetail from './pages/TrackDetail.jsx';
import TrackCompare from './pages/TrackCompare.jsx';
import AdminHome from './pages/AdminHome.jsx';
import AdminSchedule from './pages/AdminSchedule.jsx';
import AdminReports from './pages/AdminReports.jsx';
import Community from './pages/Community.jsx';
import AdminRoadmaps from './pages/AdminRoadmaps.jsx';
import Retake from './pages/Retake.jsx';
import TrackChange from './pages/TrackChange.jsx';
import Recommend from './pages/Recommend.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import Icon from './components/Icon.jsx';
import Logo from './components/Logo.jsx';
import StudentMenu, { screenOf } from './components/StudentMenu.jsx';
import ScreenSearch from './components/ScreenSearch.jsx';
import SiteNotice from './components/SiteNotice.jsx';
import Tip from './components/Tip.jsx';

const TOKEN_KEY = 'pathfolio.accessToken';
const titles = { '/': '홈', '/mypage': '마이페이지', '/roadmaps': '내 로드맵', '/courses': '교과목',
  '/graduation': '졸업 시뮬레이션', '/academic': '학업 현황', '/admin': '관리자 홈', '/admin/schedule': '학사일정 관리', '/admin/reports': '신고 관리',
  '/explore/departments': '학과 둘러보기', '/tracks/compare': '트랙 조합 비교', '/retake': '재수강 시뮬레이션',
  '/track-change': '트랙 변경 시뮬레이션', '/recommend': '나에게 맞는 트랙 찾기' };
const titleOf = path => titles[path] ?? (path.startsWith('/public/roadmaps') ? '공개 로드맵'
  : path.startsWith('/admin/roadmaps') ? '추천 로드맵 관리'
  : /^\/community\/friends.*\/timetable\/?$/.test(path) ? '시간표' : path.startsWith('/community/friends') ? '친구'
  : path.startsWith('/community') ? '게시판'
  : /^\/roadmaps\/[^/]+\/edit\/?$/.test(path) ? '로드맵 상세'
  : /^\/tracks\/[^/]+$/.test(path) ? '트랙 분석' : '페이지 없음');

function requireProfile(profile) {
  if (typeof profile?.id !== 'string' || !['STUDENT', 'ALUMNI', 'ADMIN'].includes(profile.role))
    throw new ApiError('본인 정보 응답에 계정 ID 또는 역할이 없습니다.', 0, 'PROFILE_FAILED');
  return profile;
}

function Workspace({ profile, token, onUnauthenticated, onLogout }) {
  const main = useRef(null);
  const moved = useRef(false);
  const navigate = useNavigate();
  const path = useLocation().pathname;
  const admin = profile.role === 'ADMIN';

  useEffect(() => {
    document.title = `${titleOf(path)} · Pathfolio`;
    if (moved.current) main.current?.querySelector('h1')?.focus();
    moved.current = true;
  }, [path]);

  // 다른 화면으로 옮길 때만 셈. 같은 화면 안의 탭, 목록과 상세 이동은 세지 않음
  const screen = admin ? undefined : screenOf(path);
  useEffect(() => { if (screen) recordUsage(token, screen); }, [screen, token]);

  return <>
    <header className="site-header">
      <Link to={admin ? '/admin' : '/'} className="brand"><Logo /></Link>
      {admin && <span>{profile.displayName}</span>}
      <div className="account">
        <ScreenSearch key={path} profile={profile} />
        {!admin && <Tip text="마이페이지"><NavLink to="/mypage" className="icon-button" aria-label="마이페이지"><Icon name="user" /></NavLink></Tip>}
        <button type="button" className="button secondary logout" onClick={() => {
          onLogout();
          navigate('/login', { replace: true });
        }}>로그아웃</button>
      </div>
    </header>
    <div className="layout">
      <nav aria-label="주 메뉴">
        {admin ? <>
          <NavLink to="/admin" end><Icon name="home" />관리자 홈</NavLink>
          {/* 로드맵 편집과 과목 추가 화면도 '추천 로드맵 관리' 메뉴로 표시 */}
          <Link to="/admin/roadmaps" aria-current={/^\/(admin\/roadmaps|roadmaps|courses)(\/|$)/.test(path) ? 'page' : undefined}>
            <Icon name="roadmap" />추천 로드맵 관리</Link>
          <NavLink to="/admin/schedule"><Icon name="calendar" />학사일정 관리</NavLink>
          <NavLink to="/admin/reports"><Icon name="flag" />신고 관리</NavLink>
        </> : <StudentMenu profile={profile} />}
      </nav>
      <main ref={main}>
        {/* 화면 하나에서 오류가 나도 메뉴는 그대로 사용 */}
        <ErrorBoundary path={path}>
        <Routes>
          <Route path="/" element={admin ? <Navigate to="/admin" replace /> : <Dashboard profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/admin" element={admin
            ? <AdminHome token={token} onUnauthenticated={onUnauthenticated} />
            : <Navigate to="/" replace />} />
          <Route path="/admin/schedule" element={admin
            ? <AdminSchedule token={token} onUnauthenticated={onUnauthenticated} />
            : <Navigate to="/" replace />} />
          <Route path="/admin/reports" element={admin
            ? <AdminReports token={token} onUnauthenticated={onUnauthenticated} />
            : <Navigate to="/" replace />} />
          <Route path="/community/*" element={admin ? <Navigate to="/admin" replace />
            : <Community profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/admin/roadmaps/:id?" element={admin
            ? <AdminRoadmaps token={token} onUnauthenticated={onUnauthenticated} />
            : <Navigate to="/" replace />} />
          <Route path="/public/roadmaps/:id?" element={admin ? <Navigate to="/admin" replace />
            : <PublicRoadmaps token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/mypage" element={admin ? <Navigate to="/admin" replace />
            : <MyPage profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/roadmaps" element={admin ? <Navigate to="/admin/roadmaps" replace />
            : <MyRoadmaps profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/roadmaps/:id/edit" element={
            <RoadmapEditor key={path} admin={admin} isSample={profile.isSample} token={token} onUnauthenticated={onUnauthenticated}
              currentTerm={profile.gradeLevel && profile.currentTermCode ? { planYear: profile.gradeLevel, termCode: profile.currentTermCode } : null} />} />
          <Route path="/retake" element={admin ? <Navigate to="/admin" replace />
            : <Retake token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/track-change" element={admin ? <Navigate to="/admin" replace />
            : <TrackChange profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/recommend" element={admin ? <Navigate to="/admin" replace />
            : <Recommend profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/roadmap" element={<Navigate to="/roadmaps" replace />} />
          <Route path="/graduation" element={admin ? <Navigate to="/admin" replace />
            : <Graduation profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/academic" element={admin ? <Navigate to="/admin" replace />
            : <Academic profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/courses" element={<Courses token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/sample/roadmap" element={<Navigate to="/roadmaps" replace />} />
          <Route path="/explore/departments" element={admin ? <Navigate to="/admin" replace />
            : <TrackExplore token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/tracks/compare" element={admin ? <Navigate to="/admin" replace />
            : <TrackCompare profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="/tracks/:trackId" element={admin ? <Navigate to="/admin" replace />
            : <TrackDetail profile={profile} token={token} onUnauthenticated={onUnauthenticated} />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </ErrorBoundary>
        <SiteNotice />
      </main>
    </div>
  </>;
}

export default function App() {
  const [auth, setAuth] = useState({ status: 'checking', profile: null, token: null, notice: '' });
  const generation = useRef(0);
  const navigate = useNavigate();

  const clearAuth = useCallback((notice = '') => {
    generation.current += 1;
    clearImports();
    sessionStorage.removeItem(TOKEN_KEY);
    setAuth({ status: 'signedOut', profile: null, token: null, notice, preserveTarget: false });
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY);
    if (!saved) {
      setAuth({ status: 'signedOut', profile: null, token: null, notice: '', preserveTarget: true });
      return;
    }
    const request = ++generation.current;
    getMe(saved).then(requireProfile).then(profile => {
      if (request === generation.current) setAuth({ status: 'ready', profile, token: saved, notice: '' });
    }).catch(error => {
      if (request !== generation.current) return;
      if (error.status === 401) clearAuth('로그인이 만료되었습니다. 다시 로그인해 주세요.');
      else setAuth({ status: 'error', profile: null, token: saved, notice: error.message });
    });
  }, [clearAuth]);

  useEffect(() => {
    if (!auth.token) return;
    try {
      const encoded = auth.token.split('.')[1];
      const expiry = JSON.parse(atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))).exp;
      if (!Number.isFinite(expiry)) return;
      const remaining = expiry * 1000 - Date.now();
      if (remaining <= 0) {
        clearAuth('로그인이 만료되었습니다. 다시 로그인해 주세요.');
        return;
      }
      const timeout = setTimeout(() => clearAuth('로그인이 만료되었습니다. 다시 로그인해 주세요.'), remaining);
      return () => clearTimeout(timeout);
    } catch {
      // JWT 형식 확인은 서버의 /me 요청이 담당한다.
    }
  }, [auth.token, clearAuth]);

  const signIn = useCallback(async (loginId, password, requested) => {
    const result = await login(loginId, password);
    if (!result?.accessToken) throw new ApiError('로그인 응답에 토큰이 없습니다.', 0, 'PROFILE_FAILED');
    let profile;
    try {
      profile = requireProfile(await getMe(result.accessToken));
      if (String(profile?.id) !== String(result.account?.id)) throw new Error();
    } catch (error) {
      throw new ApiError('로그인은 되었지만 본인 정보를 확인하지 못했습니다. 다시 시도해 주세요.', 0, 'PROFILE_FAILED');
    }
    generation.current += 1;
    clearImports();
    sessionStorage.setItem(TOKEN_KEY, result.accessToken);
    const adminPath = /^\/admin(\/|$)/.test(requested ?? '');
    // 관리자도 추천 로드맵을 작성할 때 편집, 교과목 화면을 사용
    const allowed = requested && (profile.role === 'ADMIN' ? adminPath || /^\/(roadmaps|courses)(\/|$)/.test(requested) : !adminPath);
    const redirect = allowed ? requested : profile.role === 'ADMIN' ? '/admin' : '/';
    setAuth({ status: 'ready', profile, token: result.accessToken, notice: '', redirect });
    return profile;
  }, []);

  const retryProfile = useCallback(async () => {
    if (!auth.token) return clearAuth();
    const request = ++generation.current;
    setAuth(current => ({ ...current, status: 'checking' }));
    try {
      const profile = requireProfile(await getMe(auth.token));
      if (request === generation.current) setAuth({ status: 'ready', profile, token: auth.token, notice: '' });
    } catch (error) {
      if (request !== generation.current) return;
      if (error.status === 401) clearAuth('로그인이 만료되었습니다. 다시 로그인해 주세요.');
      else setAuth({ status: 'error', profile: null, token: auth.token, notice: error.message });
    }
  }, [auth.token, clearAuth]);

  const onUnauthenticated = useCallback(() => clearAuth('로그인이 만료되었습니다. 다시 로그인해 주세요.'), [clearAuth]);
  const location = useLocation();

  useEffect(() => {
    if (location.pathname === '/login' && auth.status === 'signedOut' && !auth.preserveTarget)
      setAuth(current => ({ ...current, preserveTarget: true }));
  }, [location.pathname, auth.status, auth.preserveTarget]);

  if (auth.status === 'checking') return <main className="login-main login-page auth-state">
    <Logo /><p role="status">불러오는 중이에요.</p>
  </main>;
  if (auth.status === 'error') return <main className="login-main login-page auth-state">
    <Logo />
    <section className="panel login-panel">
      <h1 className="sr-only">본인 정보 확인 실패</h1>
      <p role="alert">{auth.notice}</p>
      <div className="actions">
        <button className="button secondary" onClick={() => {
          clearAuth();
          navigate('/login', { replace: true });
        }}>로그아웃</button>
        <button className="button" onClick={retryProfile}>다시 시도</button>
      </div>
    </section>
  </main>;

  if (!auth.profile && location.pathname !== '/login')
    return <Navigate to="/login" state={auth.preserveTarget ? { from: location.pathname + (location.pathname.startsWith('/community') ? location.search : '') } : null} replace />;

  if (auth.profile && location.pathname === '/login')
    return <Navigate to={auth.redirect ?? (auth.profile.role === 'ADMIN' ? '/admin' : '/')} replace />;

  return <Routes>
    <Route path="/login" element={<Login signIn={signIn} notice={auth.notice} />} />
    <Route path="/*" element={<Workspace key={auth.profile?.id} profile={auth.profile} token={auth.token}
      onUnauthenticated={onUnauthenticated} onLogout={() => clearAuth()} />} />
  </Routes>;
}
