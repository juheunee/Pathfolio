// 로드맵의 다음 학기 칸에 지난 회고의 '다음 학기에 바꿀 점' 표시
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getReflections, lastNextChange } from '../reflections.js';

// 계획을 돕는 덧붙임이라 불러오지 못하면 표시하지 않고 로드맵은 그대로 사용. token이 없으면 조회하지 않음
export function useLastReflection(token, onUnauthenticated) {
  const [text, setText] = useState(null);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    getReflections({ token, onUnauthenticated }, controller.signal)
      .then(({ items }) => setText(lastNextChange(items))).catch(() => {});
    return () => controller.abort();
  }, [token, onUnauthenticated]);
  return text;
}

export default function LastReflection({ text }) {
  return <p className="last-reflection"><span>지난 회고에서 바꿀 점</span>
    <Link to="/academic?tab=reflection">{text}</Link></p>;
}
