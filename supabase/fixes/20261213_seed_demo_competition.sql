-- ═══════════════════════════════════════════════════════════════════════════════
-- TKD365 — Données de démonstration pour une compétition (Supabase > SQL Editor)
--
-- Compétition remplie : « Championnat National Kyorugi 2026 »
--   (id f5f246f9-0924-43a1-bdbc-6eb737821fec)
--
-- Ce que le script fait :
--   0. passe la compétition en statut « en cours », datée d'aujourd'hui, 4 tatamis
--      (le Centre de commande n'affiche que les compétitions « en cours »)
--   1. 7 brackets générés (competition_brackets)
--   2. 8 inscriptions des athlètes existants (athlete_competition_entries)
--   3. 8 pesées : 6 validées, 1 en attente, 1 hors catégorie (athlete_weigh_ins)
--   4. 4 tatamis : 2 en combat, 1 en pause, 1 inactif (tatami_sessions)
--   5. 14 créneaux de combat : terminés, en cours, programmés (tatami_match_slots)
--   6. 2 affectations d'arbitres en plus des 3 existantes (referee_assignments)
--   7. Résultats publiés de 3 catégories terminées (competition_final_results)
--
-- Toutes les lignes créées ont un id qui commence par « 5eed0000- ».
-- Le script est idempotent : il supprime ces lignes puis les recrée, donc il
-- peut être relancé (les horaires des combats sont recalés sur l'heure actuelle).
--
-- Pour tout retirer :
--   DELETE FROM public.competition_final_results  WHERE id::text LIKE '5eed0000-%';
--   DELETE FROM public.tatami_match_slots         WHERE id::text LIKE '5eed0000-%';
--   DELETE FROM public.tatami_sessions            WHERE id::text LIKE '5eed0000-%';
--   DELETE FROM public.referee_assignments        WHERE id::text LIKE '5eed0000-%';
--   DELETE FROM public.athlete_competition_entries WHERE id::text LIKE '5eed0000-%';
--   DELETE FROM public.athlete_weigh_ins          WHERE id::text LIKE '5eed0000-%';
--   DELETE FROM public.competition_brackets       WHERE id::text LIKE '5eed0000-%';
--   UPDATE public.competitions SET status = 'à venir', date_start = '2026-07-15',
--          date_end = '2026-07-16', date_display = '', tatami_count = 0
--    WHERE id = 'f5f246f9-0924-43a1-bdbc-6eb737821fec';
--
-- Testé dans une transaction annulée (ROLLBACK) contre la base le 2026-12-13.
-- Le NOTICE « fn_sync_weigh_in_to_registration failed … athlete_license » est
-- attendu : ce trigger existant référence une colonne absente ; il est ignoré
-- et n'empêche pas l'enregistrement (les inscriptions sont remplies ici).
-- ═══════════════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.competitions
                 WHERE id = 'f5f246f9-0924-43a1-bdbc-6eb737821fec') THEN
    RAISE EXCEPTION 'Compétition « Championnat National Kyorugi 2026 » introuvable — rien n''a été modifié';
  END IF;
END $$;

-- ─── Nettoyage des lignes de démo d'une exécution précédente ─────────────────
DELETE FROM public.competition_final_results   WHERE id::text LIKE '5eed0000-%';
DELETE FROM public.tatami_match_slots          WHERE id::text LIKE '5eed0000-%';
DELETE FROM public.tatami_sessions             WHERE id::text LIKE '5eed0000-%';
DELETE FROM public.referee_assignments         WHERE id::text LIKE '5eed0000-%';
DELETE FROM public.athlete_competition_entries WHERE id::text LIKE '5eed0000-%';
DELETE FROM public.athlete_weigh_ins           WHERE id::text LIKE '5eed0000-%';
DELETE FROM public.competition_brackets        WHERE id::text LIKE '5eed0000-%';

-- ─── 0. Compétition : en cours aujourd'hui ───────────────────────────────────
UPDATE public.competitions
   SET status       = 'en cours',
       date_start   = to_char(current_date, 'YYYY-MM-DD'),
       date_end     = to_char(current_date, 'YYYY-MM-DD'),
       date_display = to_char(current_date, 'DD/MM/YYYY'),
       tatami_count = 4
 WHERE id = 'f5f246f9-0924-43a1-bdbc-6eb737821fec';

-- ─── 1. Brackets ─────────────────────────────────────────────────────────────
-- (competition_id, category_name) est unique : on écarte d'éventuels brackets
-- déjà créés à la main pour les mêmes catégories.
INSERT INTO public.competition_brackets
  (id, competition_id, category_name, bracket_type, participants_count,
   is_generated, generated_at, publication_status, published_at, notes)
SELECT v.id::uuid, 'f5f246f9-0924-43a1-bdbc-6eb737821fec', v.cat,
       'single_elimination', v.n, true, now() - interval '1 day',
       'published', now() - interval '1 day', 'Données de démonstration'
  FROM (VALUES
    ('5eed0000-0007-4000-8000-000000000001', 'Senior H -58kg', 8),
    ('5eed0000-0007-4000-8000-000000000002', 'Senior H -68kg', 8),
    ('5eed0000-0007-4000-8000-000000000003', 'Senior H -80kg', 4),
    ('5eed0000-0007-4000-8000-000000000004', 'Senior F -49kg', 4),
    ('5eed0000-0007-4000-8000-000000000005', 'Senior F -57kg', 4),
    ('5eed0000-0007-4000-8000-000000000006', 'Senior F -62kg', 4),
    ('5eed0000-0007-4000-8000-000000000007', 'Minime F -38kg', 4)
  ) AS v(id, cat, n)
 WHERE NOT EXISTS (
   SELECT 1 FROM public.competition_brackets b
    WHERE b.competition_id = 'f5f246f9-0924-43a1-bdbc-6eb737821fec'
      AND b.category_name = v.cat);

-- ─── 2. Pesées (athlètes existants, rattachés par licence) ───────────────────
-- Un trigger confirme automatiquement la catégorie des pesées « passed ».
INSERT INTO public.athlete_weigh_ins
  (id, competition_id, athlete_id, license_no, athlete_name, club, gender, age_group,
   declared_weight, measured_weight, category_name, weigh_in_status, weigh_in_time,
   official_name, notes)
SELECT v.id::uuid, 'f5f246f9-0924-43a1-bdbc-6eb737821fec', a.id, a.license_no, a.name, a.club,
       v.gender, v.age_group, v.declared, v.measured, v.cat,
       v.status::weigh_in_status,
       CASE WHEN v.status = 'pending' THEN NULL ELSE now() - interval '3 hours' END,
       CASE WHEN v.status = 'pending' THEN NULL ELSE 'Commission de pesée' END,
       v.notes
  FROM (VALUES
    ('5eed0000-0003-4000-8000-000000000001', 'TKD-2024-001', 'H', 'Senior', 58.0, 57.6, 'Senior H -58kg', 'passed', NULL),
    ('5eed0000-0003-4000-8000-000000000002', 'TKD-2024-002', 'F', 'Senior', 49.0, 48.7, 'Senior F -49kg', 'passed', NULL),
    ('5eed0000-0003-4000-8000-000000000003', 'TKD-2024-003', 'H', 'Senior', 68.0, 67.2, 'Senior H -68kg', 'passed', NULL),
    ('5eed0000-0003-4000-8000-000000000004', 'TKD-2024-004', 'F', 'Senior', 57.0, 56.4, 'Senior F -57kg', 'passed', NULL),
    ('5eed0000-0003-4000-8000-000000000005', 'TKD-2024-005', 'H', 'Senior', 54.0, NULL, 'Senior H -54kg', 'pending', 'Pas encore passé à la balance'),
    ('5eed0000-0003-4000-8000-000000000006', 'TKD-2024-006', 'F', 'Minime', 37.0, 36.8, 'Minime F -38kg', 'passed', NULL),
    ('5eed0000-0003-4000-8000-000000000007', 'TKD-2024-007', 'H', 'Senior', 80.0, 79.5, 'Senior H -80kg', 'passed', NULL),
    ('5eed0000-0003-4000-8000-000000000008', 'TKD-2024-008', 'F', 'Senior', 62.0, 63.8, 'Senior F -62kg', 'failed', 'Hors catégorie de 1,8 kg')
  ) AS v(id, license, gender, age_group, declared, measured, cat, status, notes)
  JOIN public.athletes a ON a.license_no = v.license;

-- ─── 3. Inscriptions (certificats médicaux : 7 vérifiés sur 8) ──────────────
INSERT INTO public.athlete_competition_entries
  (id, athlete_id, competition_id, competition_name, competition_type, competition_date,
   location, category, category_name, weight_category, discipline,
   entry_status, admin_approval_status, payment_status, fee_confirmed,
   medical_cert_status, medical_cert_valid, licence_valid, license_valid, licence_status,
   weigh_in_status, weigh_in_id, weigh_in_declared_weight, weigh_in_measured_weight, weigh_in_at,
   submitted_by_role, submitted_at)
SELECT replace(w.id::text, '5eed0000-0003-', '5eed0000-0006-')::uuid,
       w.athlete_id, w.competition_id, c.name, 'Kyorugi', c.date_start,
       c.location, w.category_name, w.category_name, w.category_name, 'Kyorugi',
       CASE WHEN w.weigh_in_status = 'failed' THEN 'rejected' ELSE 'approved' END,
       CASE WHEN w.weigh_in_status = 'failed' THEN 'rejected' ELSE 'approved' END,
       'paid', true,
       CASE WHEN w.license_no = 'TKD-2024-005' THEN 'pending' ELSE 'verified' END,
       w.license_no <> 'TKD-2024-005',
       true, true, 'verified',
       w.weigh_in_status::text, w.id, w.declared_weight, w.measured_weight, w.weigh_in_time,
       'club', now() - interval '20 days'
  FROM public.athlete_weigh_ins w
  JOIN public.competitions c ON c.id = w.competition_id
 WHERE w.id::text LIKE '5eed0000-0003-%';

-- ─── 4. Tatamis ──────────────────────────────────────────────────────────────
INSERT INTO public.tatami_sessions
  (id, competition_id, tatami_number, tatami_name, tatami_status, discipline,
   red_athlete, red_club, red_score, red_gam_jeom,
   blue_athlete, blue_club, blue_score, blue_gam_jeom,
   round_number, time_remaining_secs, is_running, category_name, round_name, referee_name)
VALUES
  ('5eed0000-0001-4000-8000-000000000001', 'f5f246f9-0924-43a1-bdbc-6eb737821fec', 1, 'Tatami 1', 'active', 'kyorugi',
   'Youssef Tazi', 'Club Marrakech TKD', 7, 1,
   'Omar Fassi', 'Club Rabat Champions', 5, 2,
   2, 74, true, 'Senior H -68kg', 'Demi-finale', 'PF CIV'),
  ('5eed0000-0001-4000-8000-000000000002', 'f5f246f9-0924-43a1-bdbc-6eb737821fec', 2, 'Tatami 2', 'active', 'kyorugi',
   'Ahmed Benali', 'Club Atlas Casablanca', 3, 0,
   'Rachid Amrani', 'Club Fes TKD', 4, 1,
   1, 102, true, 'Senior H -58kg', 'Quart de finale', 'PF CIV'),
  ('5eed0000-0001-4000-8000-000000000003', 'f5f246f9-0924-43a1-bdbc-6eb737821fec', 3, 'Tatami 3', 'break', 'kyorugi',
   NULL, NULL, 0, 0, NULL, NULL, 0, 0,
   1, 120, false, NULL, NULL, 'PF CIV'),
  ('5eed0000-0001-4000-8000-000000000004', 'f5f246f9-0924-43a1-bdbc-6eb737821fec', 4, 'Tatami 4', 'idle', 'kyorugi',
   NULL, NULL, 0, 0, NULL, NULL, 0, 0,
   1, 120, false, NULL, NULL, NULL);

-- ─── 5. Créneaux de combat (horaires calés sur l'heure d'exécution) ─────────
INSERT INTO public.tatami_match_slots
  (id, competition_id, bracket_id, category_name, match_id, red_athlete, blue_athlete,
   round_name, round_number, tatami_number, scheduled_time, duration_minutes, slot_status, notes)
SELECT v.id::uuid, 'f5f246f9-0924-43a1-bdbc-6eb737821fec', b.id, v.cat, v.match_id,
       v.red, v.blue, v.round_name, v.round_no, v.tatami,
       date_trunc('minute', now()) + make_interval(mins => v.offset_min), 10,
       v.status::slot_status, 'Données de démonstration'
  FROM (VALUES
    -- Terminés (catégories dont les résultats sont publiés)
    ('5eed0000-0002-4000-8000-000000000001', 'Senior F -49kg', 'F49-SF1', 'Fatima Zahra Idrissi', 'Houda Kettani',  'Demi-finale',    2, 3, -150, 'completed'),
    ('5eed0000-0002-4000-8000-000000000002', 'Senior F -49kg', 'F49-F',   'Fatima Zahra Idrissi', 'Imane Chraibi',  'Finale',         3, 3, -100, 'completed'),
    ('5eed0000-0002-4000-8000-000000000003', 'Senior F -57kg', 'F57-F',   'Leila Bennani',        'Sara Moussaoui', 'Finale',         3, 4,  -90, 'completed'),
    ('5eed0000-0002-4000-8000-000000000004', 'Senior H -80kg', 'H80-SF2', 'Mehdi Lahlou',         'Anas Squalli',   'Demi-finale',    2, 3,  -60, 'completed'),
    -- En cours
    ('5eed0000-0002-4000-8000-000000000005', 'Senior H -68kg', 'H68-SF1', 'Youssef Tazi',         'Omar Fassi',     'Demi-finale',    2, 1,   -4, 'in_progress'),
    ('5eed0000-0002-4000-8000-000000000006', 'Senior H -58kg', 'H58-QF2', 'Ahmed Benali',         'Rachid Amrani',  'Quart de finale',1, 2,   -2, 'in_progress'),
    -- Programmés
    ('5eed0000-0002-4000-8000-000000000007', 'Senior H -58kg', 'H58-QF3', 'Karim Belhaj',         'Hamza Ziani',    'Quart de finale',1, 2,   10, 'scheduled'),
    ('5eed0000-0002-4000-8000-000000000008', 'Senior H -68kg', 'H68-SF2', 'Ilyas Mansouri',       'Adil Raji',      'Demi-finale',    2, 1,   12, 'scheduled'),
    ('5eed0000-0002-4000-8000-000000000009', 'Minime F -38kg', 'M38-SF1', 'Nadia Berrada',        'Salma Tahiri',   'Demi-finale',    2, 3,   15, 'scheduled'),
    ('5eed0000-0002-4000-8000-000000000010', 'Minime F -38kg', 'M38-SF2', 'Aya Lamrani',          'Rim Ouazzani',   'Demi-finale',    2, 4,   15, 'scheduled'),
    ('5eed0000-0002-4000-8000-000000000011', 'Senior H -58kg', 'H58-QF4', 'Said Naciri',          'Zakaria Hilali', 'Quart de finale',1, 2,   22, 'scheduled'),
    ('5eed0000-0002-4000-8000-000000000012', 'Senior H -68kg', 'H68-F',   'À déterminer',         'À déterminer',   'Finale',         3, 1,   45, 'scheduled'),
    ('5eed0000-0002-4000-8000-000000000013', 'Minime F -38kg', 'M38-F',   'À déterminer',         'À déterminer',   'Finale',         3, 3,   50, 'scheduled'),
    ('5eed0000-0002-4000-8000-000000000014', 'Senior H -58kg', 'H58-SF1', 'À déterminer',         'À déterminer',   'Demi-finale',    2, 2,   60, 'scheduled')
  ) AS v(id, cat, match_id, red, blue, round_name, round_no, tatami, offset_min, status)
  LEFT JOIN public.competition_brackets b
    ON b.competition_id = 'f5f246f9-0924-43a1-bdbc-6eb737821fec' AND b.category_name = v.cat;

-- Le tatami en combat pointe vers son créneau courant
UPDATE public.tatami_sessions SET current_match_id = '5eed0000-0002-4000-8000-000000000005'
 WHERE id = '5eed0000-0001-4000-8000-000000000001';
UPDATE public.tatami_sessions SET current_match_id = '5eed0000-0002-4000-8000-000000000006'
 WHERE id = '5eed0000-0001-4000-8000-000000000002';

-- ─── 6. Arbitres (en plus des 3 affectations existantes, tatamis 1 à 3) ─────
-- referee_id reste NULL si le profil n'existe plus (clé étrangère).
INSERT INTO public.referee_assignments
  (id, referee_id, competition_id, referee_role, assignment_status, assigned_date,
   match_date, location, notes, tatami_number, discipline, availability_status, confirmed_at)
VALUES
  ('5eed0000-0004-4000-8000-000000000001',
   (SELECT id FROM public.user_profiles WHERE id = '569c36ab-9d0c-489d-b854-2ad3ca5bb854'),
   'f5f246f9-0924-43a1-bdbc-6eb737821fec', 'arbitre_central', 'confirmed', current_date,
   current_date, 'Tatami 4', 'Arbitre central — données de démonstration', 4, 'kyorugi', 'available', now()),
  ('5eed0000-0004-4000-8000-000000000002',
   (SELECT id FROM public.user_profiles WHERE id = 'cb63782a-a819-4703-83a7-9200276595b5'),
   'f5f246f9-0924-43a1-bdbc-6eb737821fec', 'superviseur', 'confirmed', current_date,
   current_date, 'Salle principale', 'Superviseur de compétition — données de démonstration', NULL, 'kyorugi', 'available', now());

-- ─── 7. Résultats publiés (3 catégories terminées) ───────────────────────────
INSERT INTO public.competition_final_results
  (id, competition_id, category_name, event_type, athlete_name, athlete_club,
   final_rank, medal, total_score, ranking_points_awarded,
   publish_status, recorded_at, notes)
SELECT v.id::uuid, 'f5f246f9-0924-43a1-bdbc-6eb737821fec', v.cat, 'Kyorugi', v.athlete, v.club,
       v.rnk, v.medal, v.score, v.pts, 'published', now() - interval '30 minutes',
       'Données de démonstration'
  FROM (VALUES
    ('5eed0000-0005-4000-8000-000000000001', 'Senior F -49kg', 'Fatima Zahra Idrissi', 'Club Atlas Casablanca', 1, 'gold',   14.00, 100),
    ('5eed0000-0005-4000-8000-000000000002', 'Senior F -49kg', 'Imane Chraibi',        'Club Tanger Elite',     2, 'silver',  9.00,  70),
    ('5eed0000-0005-4000-8000-000000000003', 'Senior F -49kg', 'Houda Kettani',        'Club Meknes TKD',       3, 'bronze',  8.00,  50),
    ('5eed0000-0005-4000-8000-000000000004', 'Senior F -49kg', 'Meryem Saadi',         'Club Agadir TKD',       3, 'bronze',  6.00,  50),
    ('5eed0000-0005-4000-8000-000000000005', 'Senior F -57kg', 'Leila Bennani',        'Club Marrakech TKD',    1, 'gold',   12.00, 100),
    ('5eed0000-0005-4000-8000-000000000006', 'Senior F -57kg', 'Sara Moussaoui',       'Club Rabat Champions',  2, 'silver', 10.00,  70),
    ('5eed0000-0005-4000-8000-000000000007', 'Senior F -57kg', 'Ghita Bouzid',         'Club Fes TKD',          3, 'bronze',  7.00,  50),
    ('5eed0000-0005-4000-8000-000000000008', 'Senior H -80kg', 'Yassine Chakir',       'Club Atlas Casablanca', 1, 'gold',   16.00, 100),
    ('5eed0000-0005-4000-8000-000000000009', 'Senior H -80kg', 'Anas Squalli',         'Club Tanger Elite',     2, 'silver', 11.00,  70),
    ('5eed0000-0005-4000-8000-000000000010', 'Senior H -80kg', 'Mehdi Lahlou',         'Club Tanger Elite',     3, 'bronze',  9.00,  50)
  ) AS v(id, cat, athlete, club, rnk, medal, score, pts);

COMMIT;

-- Vérification rapide (facultatif)
-- SELECT 'tatamis' t, count(*) FROM tatami_sessions WHERE id::text LIKE '5eed0000-%'
-- UNION ALL SELECT 'créneaux', count(*) FROM tatami_match_slots WHERE id::text LIKE '5eed0000-%'
-- UNION ALL SELECT 'pesées', count(*) FROM athlete_weigh_ins WHERE id::text LIKE '5eed0000-%'
-- UNION ALL SELECT 'inscriptions', count(*) FROM athlete_competition_entries WHERE id::text LIKE '5eed0000-%'
-- UNION ALL SELECT 'arbitres', count(*) FROM referee_assignments WHERE id::text LIKE '5eed0000-%'
-- UNION ALL SELECT 'résultats', count(*) FROM competition_final_results WHERE id::text LIKE '5eed0000-%'
-- UNION ALL SELECT 'brackets', count(*) FROM competition_brackets WHERE id::text LIKE '5eed0000-%';
