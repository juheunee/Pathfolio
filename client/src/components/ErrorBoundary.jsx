import React from 'react';
import PageTitle from './PageTitle.jsx';

// 화면을 그리다 예상하지 못한 오류가 나면 흰 화면 대신 안내 표시. React 는 이 기능을 클래스 컴포넌트로만 제공
// path: 오류가 난 뒤 이 주소가 바뀌면 정상 화면으로 복귀. 없으면 메뉴까지 그리지 못한 경우라 안내를 main 으로 감쌈
export default class ErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous) {
    if (this.state.failed && previous.path !== this.props.path) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const Box = this.props.path ? React.Fragment : 'main';
    return <Box>
      <PageTitle title="화면을 보여주지 못했어요" />
      <p role="alert">다시 시도해도 같으면 잠시 후에 들어와 주세요.</p>
      <div><button type="button" className="button" onClick={() => window.location.reload()}>다시 시도</button></div>
    </Box>;
  }
}
