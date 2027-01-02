import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getMyRoadmaps, getRoadmap } from '../api.js';
import { semesters } from '../academicRecords.js';
import { NEW_ROADMAP_LINK } from '../newRoadmap.js';
import { buildBoard } from '../roadmapBoard.js';

export default function ReflectionPlan({ token, onUnauthenticated }) {
  const [maps, setMaps] = useState(null);
  const [mapId, setMapId] = useState('');
  const [terms, setTerms] = useState(null);
  const [termId, setTermId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getMyRoadmaps(token, onUnauthenticated).then(({ items }) => {
      if (!active) return;
      setMaps(items);
      setMapId(items.find(m => m.isRepresentative)?.id ?? items[0]?.id ?? '');
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [token, onUnauthenticated]);

  useEffect(() => {
    if (!mapId) return;
    let active = true;
    getRoadmap(token, mapId, onUnauthenticated).then(map => {
      if (active) setTerms(buildBoard(map.terms).years.flatMap(y => y.columns.flat())
        .map(slot => slot.term).filter(t => t && !t.incomplete));
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [mapId, token, onUnauthenticated]);

  return <section className="panel reflection">
    <h3>다음 학기 계획 세우기</h3>
    {error && <p role="alert">{error}</p>}
    {!maps ? !error && <p role="status">불러오는 중…</p>
      : !maps.length ? <Link className="button" to={NEW_ROADMAP_LINK}>로드맵 만들기</Link>
      : <div className="ledger-filters">
          <label className="field">로드맵
            <select value={mapId} onChange={e => {
              setError(''); setTerms(null); setTermId(''); setMapId(e.target.value);
            }}>
              {maps.map(m => <option key={m.id} value={m.id}>{m.title}{m.isRepresentative && ' (대표)'}</option>)}
            </select>
          </label>
          <label className="field">학기
            <select value={termId} disabled={!terms?.length} onChange={e => setTermId(e.target.value)}>
              <option value="">학기 선택</option>
              {terms?.map(t => <option key={t.id} value={t.id}>{t.planYear}학년 {semesters[t.termCode]}</option>)}
            </select>
          </label>
          {termId && <Link className="button" to={'/roadmaps/' + mapId + '/edit'} state={{ focusTerm: termId }}>계획 수정</Link>}
        </div>}
  </section>;
}
