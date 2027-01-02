import React from 'react';
import { Link } from 'react-router';
import PageTitle from '../components/PageTitle.jsx';

export default function NotFound() {
  return <>
    <PageTitle title="페이지를 찾을 수 없어요" />
    <p>주소가 잘못되었거나 없어진 페이지예요.</p>
    <div><Link to="/" className="button">홈으로</Link></div>
  </>;
}
