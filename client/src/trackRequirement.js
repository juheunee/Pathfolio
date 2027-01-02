// 트랙 하나의 졸업 기준(학업이수가이드, 24학번 이후 융합전공Ⅰ): 전공기초 3 · 전공필수 15 · 전공선택 21
export const TRACK_REQUIREMENT = [
  { category: 'MAJOR_BASIC', credits: 3 },
  { category: 'MAJOR_REQUIRED', credits: 15 },
  { category: 'MAJOR_ELECTIVE', credits: 21 },
];

export const requirementTotal = () => TRACK_REQUIREMENT.reduce((sum, r) => sum + r.credits, 0);

// 과목 탭 설명: 탭의 학점은 목록에 있는 과목의 합계라 졸업 기준보다 큼
export const listedCreditsHelp = category =>
  `목록에 있는 과목 수와 학점이에요. 졸업하려면 이 중 ${TRACK_REQUIREMENT.find(r => r.category === category).credits}학점 이상이 필요해요.`;
