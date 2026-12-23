CREATE TABLE semester_reflections (
  account_id NUMBER(10) NOT NULL REFERENCES accounts(id),
  academic_year NUMBER(4) NOT NULL,
  term_code VARCHAR2(10) NOT NULL CHECK (term_code IN ('1','2','SUMMER','WINTER','SANGSANG')),
  satisfaction NUMBER NOT NULL CHECK (satisfaction IN (1,2,3,4,5)),
  went_well VARCHAR2(500 CHAR) NOT NULL CHECK (TRIM(went_well) IS NOT NULL),
  next_change VARCHAR2(500 CHAR) NOT NULL CHECK (TRIM(next_change) IS NOT NULL),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_semester_reflections PRIMARY KEY (account_id, academic_year, term_code)
);
