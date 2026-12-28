-- COMM-01. 글의 소프트 삭제와 숨김은 연결을 보존하고 물리 삭제만 연결을 정리한다.
CREATE TABLE community_post_courses (
  post_id NUMBER(10) NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  course_id NUMBER(10) NOT NULL REFERENCES courses(id),
  sort_order NUMBER(1) NOT NULL CHECK (sort_order BETWEEN 0 AND 4),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  PRIMARY KEY (post_id, course_id),
  UNIQUE (post_id, sort_order)
);

CREATE INDEX ix_post_courses_course ON community_post_courses(course_id);
