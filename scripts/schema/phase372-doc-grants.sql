-- Fixture only. The selected helpers and definer RPCs are the existing reviewed
-- implementations; no permission on the document tables or storage is opened.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tkd23_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.is_club_dossier_accessible(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.phase23_request_document_access(text,text,boolean),public.phase23_document_audit(integer)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.phase23_request_document_access(text,text,boolean),public.phase23_document_audit(integer) TO authenticated;
