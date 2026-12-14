-- TKD365 — Remettre en brouillon les résultats déjà publiés avant la phase
-- officielle de leur compétition.
--
-- Correctif ciblé : le pré-contrôle du 14 décembre 2026 a trouvé 10 lignes
-- concernées dans competition_final_results et aucune dans
-- leaderboard_publish_log. Le script ne supprime aucune ligne et ne révoque
-- ni les classements fédéraux, ni les notifications déjà envoyées.
-- Le déclencheur existant recalculera le classement des clubs pour chaque
-- ligne modifiée; cette fonction agrège les médailles sans tenir compte du
-- publish_status, donc les totaux devraient rester identiques.
--
-- À exécuter manuellement dans Supabase seulement après avoir vérifié la
-- liste affichée ci-dessous. Le bloc transactionnel annule tout si le nombre
-- de lignes a changé depuis le pré-contrôle.

SELECT
  r.id,
  r.competition_id,
  r.category_name,
  w.phase AS workflow_phase,
  r.publish_status
FROM public.competition_final_results AS r
LEFT JOIN public.competition_workflow_states AS w
  ON w.competition_id = r.competition_id
WHERE r.publish_status = 'published'
  AND w.phase IS DISTINCT FROM 'published'
ORDER BY r.competition_id, r.category_name;

BEGIN;

DO $$
DECLARE
  v_before_count integer;
  v_updated_count integer;
BEGIN
  SELECT count(*)
    INTO v_before_count
  FROM public.competition_final_results AS r
  LEFT JOIN public.competition_workflow_states AS w
    ON w.competition_id = r.competition_id
  WHERE r.publish_status = 'published'
    AND w.phase IS DISTINCT FROM 'published';

  IF v_before_count <> 10 THEN
    RAISE EXCEPTION
      'Expected 10 premature published results, found %. Review the current rows before applying cleanup.',
      v_before_count;
  END IF;

  UPDATE public.competition_final_results AS r
  SET publish_status = 'draft',
      updated_at = now()
  WHERE r.publish_status = 'published'
    AND NOT EXISTS (
      SELECT 1
      FROM public.competition_workflow_states AS w
      WHERE w.competition_id = r.competition_id
        AND w.phase = 'published'
    );

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  IF v_updated_count <> 10 THEN
    RAISE EXCEPTION
      'Expected to draft 10 premature results, updated %. Transaction rolled back.',
      v_updated_count;
  END IF;
END;
$$;

SELECT count(*) AS remaining_premature_published_results
FROM public.competition_final_results AS r
LEFT JOIN public.competition_workflow_states AS w
  ON w.competition_id = r.competition_id
WHERE r.publish_status = 'published'
  AND w.phase IS DISTINCT FROM 'published';

COMMIT;
