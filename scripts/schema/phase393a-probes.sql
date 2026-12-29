-- Local synthetic proof only.
BEGIN;
DO $$
DECLARE g uuid;
BEGIN
 INSERT INTO public.grade_passages DEFAULT VALUES RETURNING id INTO g;
 IF NOT EXISTS(SELECT 1 FROM public.grade_passages WHERE id=g AND approval_status='soumis') THEN
  RAISE EXCEPTION 'Grade default mismatch';
 END IF;
 BEGIN
  EXECUTE 'UPDATE public.grade_passages SET approval_status = ''approved'' WHERE id = $1' USING g;
  RAISE EXCEPTION 'Competition status accepted for grade';
 EXCEPTION WHEN invalid_text_representation THEN NULL;
 END;
 IF has_table_privilege('authenticated','public.grade_passages','UPDATE') OR has_table_privilege('authenticated','public.grade_passages','INSERT') OR has_table_privilege('authenticated','public.grade_passages','DELETE') OR has_table_privilege('service_role','public.grade_passages','SELECT') THEN
  RAISE EXCEPTION 'Unexpected direct privilege';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_index WHERE indexrelid='public.phase393a_candidate_grade_passage_unique'::regclass AND indisunique AND indisvalid) THEN
  RAISE EXCEPTION 'Missing unique relation index';
 END IF;
END $$;
ROLLBACK;
