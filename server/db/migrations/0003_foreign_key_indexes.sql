-- 로드맵, 카드를 부모로 둔 외래키 인덱스
-- 부모 행 삭제 시 자식 칸에 인덱스가 없으면 Oracle 이 자식 테이블 전체를 잠가, 동시 삭제끼리 대기, 교착(ORA-00060) 발생

CREATE INDEX ix_milestones_roadmap ON milestones (roadmap_id);
CREATE INDEX ix_roadmaps_copied_from ON roadmaps (copied_from_id);
CREATE INDEX ix_imports_target ON roadmap_import_events (target_roadmap_id);
CREATE INDEX ix_imports_source_item ON roadmap_import_events (source_item_id);
CREATE INDEX ix_imports_target_item ON roadmap_import_events (target_item_id);
