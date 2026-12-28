import React from 'react';
export default function ProfileStrip({ profile }) {
  return <dl className="panel profile">
    <div><dt>학년·학기</dt><dd>{profile.role === 'ALUMNI' ? '졸업' : profile.gradeLevel == null ? '정보 없음' : `${profile.gradeLevel}학년 ${profile.currentTermCode ? `${profile.currentTermCode}학기` : '학기 미정'}`}</dd></div>
    <div><dt>입학년도</dt><dd>{profile.admissionYear == null ? '정보 없음' : `${profile.admissionYear}년`}</dd></div>
    <div><dt>1트랙</dt><dd>{profile.actualPrimaryTrack?.name ?? '미선택'}</dd></div>
    <div><dt>2트랙</dt><dd>{profile.actualSecondaryTrack?.name ?? '미선택'}</dd></div>
  </dl>;
}
