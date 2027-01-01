// 트랙 선택 목록 공통 기준(12/30 회의 수정 사항 15번): 트랙은 소속 학부별로 묶고, 묶음 이름은 "단과대학 · 학부"
// 트랙 변경, 트랙 조합 비교 등 트랙을 고르는 select 의 optgroup 에 사용
export function groupByDepartment(tracks) {
  const groups = new Map();
  for (const t of tracks) {
    const name = t.department?.name ?? t.departmentName ?? '기타';
    const college = t.department?.collegeName ?? t.collegeName ?? '';
    if (!groups.has(name)) groups.set(name, { name, label: college ? `${college} · ${name}` : name, items: [] });
    groups.get(name).items.push(t);
  }
  return [...groups.values()];
}
