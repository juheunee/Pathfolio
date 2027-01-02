// 학생 왼쪽 메뉴: 큰 메뉴 6개와 하위 메뉴. 하위 메뉴가 있는 항목은 누르면 이동하지 않고 펼침
import React, { Fragment } from 'react';
import { Link, useLocation } from 'react-router';
import { hiddenScreens } from '../screenSearch.js';
import Icon from './Icon.jsx';

// screen: 이용 횟수를 셀 때 쓰는 화면 구분값(server/src/usage.js와 같은 값)
// here: 이 메뉴로 표시할 주소. 상세 화면(로드맵 편집, 트랙 분석, 친구 로드맵 등)도 해당 메뉴에 포함
const menus = [
  { icon: 'home', label: '홈', to: '/', screen: 'home', here: /^\/$/ },
  { icon: 'compass', label: '트랙 탐색', items: [
    { label: '학과 둘러보기', to: '/explore/departments', screen: 'departments', here: /^\/(explore|tracks\/(?!compare(\/|$)))/ },
    { label: '트랙 추천', to: '/recommend', screen: 'recommend', here: /^\/recommend/ },
    { label: '트랙 조합 비교', to: '/tracks/compare', screen: 'track-compare', here: /^\/tracks\/compare/ },
    { label: '트랙 변경', to: '/track-change', screen: 'track-change', here: /^\/track-change/ },
  ] },
  { icon: 'roadmap', label: '내 로드맵', items: [
    { label: '로드맵 목록', to: '/roadmaps', screen: 'roadmaps', here: /^\/roadmaps/ },
    { label: '학업 현황', to: '/academic', screen: 'academic', here: /^\/academic/ },
    { label: '졸업 시뮬레이션', to: '/graduation', screen: 'graduation', here: /^\/graduation/ },
    { label: '재수강', to: '/retake', screen: 'retake', here: /^\/retake/ },
  ] },
  { icon: 'book', label: '교과목', to: '/courses', screen: 'courses', here: /^\/courses/ },
  { icon: 'globe', label: '공개 로드맵', to: '/public/roadmaps', screen: 'public-roadmaps', here: /^\/public\/roadmaps/ },
  { icon: 'chat', label: '커뮤니티', items: [
    { label: '게시판', to: '/community', screen: 'community', here: /^\/community(?!\/friends(\/|$))/ },
    { label: '친구', to: '/community/friends', screen: 'friends', here: /^\/community\/friends(?!.*\/timetable\/?$)/ },
    { label: '시간표', to: '/community/friends/timetable', screen: 'timetable', here: /^\/community\/friends\/(.+\/)?timetable\/?$/ },
  ] },
];

// 주소가 속한 화면 구분값. 없는 주소는 undefined
export const screenOf = path => (path === '/mypage' ? 'mypage'
  : menus.flatMap(menu => menu.items ?? menu).find(item => item.here.test(path))?.screen);

export default function StudentMenu({ profile }) {
  const path = useLocation().pathname;
  const hidden = hiddenScreens(profile);
  const current = item => (item.here.test(path) ? 'page' : undefined);
  // 화면을 옮길 때마다 새로 그려 지금 화면이 속한 메뉴만 펼친 상태로 맞춤
  return <Fragment key={path}>{menus.map(({ icon, label, items, ...menu }) => {
    const name = <><Icon name={icon} />{label}</>;
    if (!items) return <Link key={label} to={menu.to} aria-current={current(menu)}>{name}</Link>;
    const here = items.some(current);
    // name이 같은 details는 브라우저가 한 번에 하나만 펼침
    return <details key={label} name="student-menu" open={here} className={here ? 'here' : undefined}>
      <summary>{name}</summary>
      {items.filter(item => !hidden.includes(item.to))
        .map(item => <Link key={item.to} to={item.to} aria-current={current(item)}>{item.label}</Link>)}
    </details>;
  })}</Fragment>;
}
