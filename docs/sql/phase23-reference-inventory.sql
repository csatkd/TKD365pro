-- OPTIONNEL, uniquement sur environnement autorisé, après revue du schéma.
-- Répartition agrégée; ne renvoie aucune URL, nom, identifiant, donnée médicale.
-- Ne pas exécuter automatiquement ni sur production sans autorisation.
WITH refs(source,ref) AS (
  SELECT 'athlete_competition_entries.medical_cert_url',medical_cert_url FROM public.athlete_competition_entries
  UNION ALL SELECT 'athlete_competition_entries.licence_url',licence_url FROM public.athlete_competition_entries
  UNION ALL SELECT 'athlete_competition_entries.payment_proof_url',payment_proof_url FROM public.athlete_competition_entries
  UNION ALL SELECT 'public_registrations.medical_cert_url',medical_cert_url FROM public.public_registrations
  UNION ALL SELECT 'event_registrations.medical_cert_url',medical_cert_url FROM public.event_registrations
  UNION ALL SELECT 'club_documents.file_url',file_url FROM public.club_documents
  UNION ALL SELECT 'club_registration_documents.file_path',file_path FROM public.club_registration_documents
)
SELECT source,CASE WHEN ref IS NULL OR btrim(ref)='' THEN 'absente'
  WHEN ref LIKE 'tkd-doc:%' THEN 'canonique à vérifier'
  WHEN ref LIKE '%/storage/v1/object/%' THEN 'URL héritée à vérifier'
  WHEN source='club_registration_documents.file_path' THEN 'chemin hérité à vérifier'
  ELSE 'référence non reconnue' END AS classification,count(*) AS total
FROM refs GROUP BY 1,2 ORDER BY 1,2;
