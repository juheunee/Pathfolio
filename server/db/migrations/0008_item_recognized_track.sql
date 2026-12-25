-- 두 트랙 모두에 인정되는 교과 카드에서 학생이 고른 인정 트랙. NULL 이면 선택하지 않음(졸업 계산이 자동 배정)
ALTER TABLE roadmap_items ADD recognized_track_id NUMBER(10)
  CONSTRAINT fk_items_recognized_track REFERENCES tracks (id);

-- 인정 트랙은 교과 카드에만
ALTER TABLE roadmap_items ADD CONSTRAINT ck_items_recognized_course CHECK (recognized_track_id IS NULL OR kind = 'COURSE');
