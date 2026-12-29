import { createClient } from '@/lib/supabase/client';
type Client = ReturnType<typeof createClient>;
type Claim = { id: string; competition_id: string | null; updated_at: string };
export async function applyAppeal(client: Client, claim: Claim, operation: string, fields: Record<string, unknown>) {
  const { data, error } = await client.rpc('phase384_appeal', {
    p_competition: claim.competition_id, p_id: claim.id,
    p_expected: operation === 'create' ? null : claim.updated_at,
    p_operation: operation, p_fields: fields,
  });
  if (error || data?.status !== 'applied' || data?.id !== claim.id || !data?.row) {
    throw new Error(error?.message || 'Décision non confirmée par le serveur.');
  }
  return data.row;
}
export async function uploadAppealAttachment(client: Client, claim: Claim, file: File) {
  if (!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type) || file.size < 1 || file.size > 20 * 1024 * 1024) throw new Error('Format ou taille non autorisé (PDF, JPEG, PNG, WebP, max. 20 Mo).');
  const id = crypto.randomUUID();
  const { data: reserve, error } = await client.rpc('phase384_attachment', {
    p_competition: claim.competition_id, p_dispute: claim.id, p_id: id, p_action: 'reserve', p_fields: { filename: file.name, size: file.size, type: file.type },
  });
  const path = claim.competition_id + '/' + claim.id + '/' + id;
  if (error || reserve?.status !== 'reserved' || reserve?.path !== path) throw new Error(error?.message || 'Réservation non confirmée.');
  const { error: uploadError } = await client.storage.from('phase384-appeal-evidence').upload(path, file, { upsert: false });
  if (uploadError) throw new Error(uploadError.message);
  const { data, error: sealError } = await client.rpc('phase384_attachment', { p_competition: claim.competition_id, p_dispute: claim.id, p_id: id, p_action: 'seal', p_fields: {} });
  if (sealError || data?.status !== 'applied' || data?.id !== id || !data?.row) throw new Error(sealError?.message || 'Preuve non scellée.');
  return data.row;
}
export async function removeAppealAttachment(client: Client, claim: Claim, path: string) {
  const id = checkedPath(claim, path);
  const { data, error } = await client.rpc('phase384_attachment', { p_competition: claim.competition_id, p_dispute: claim.id, p_id: id, p_action: 'remove', p_fields: {} });
  if (error || data?.status !== 'applied' || data?.id !== id || !data?.row) throw new Error(error?.message || 'Retrait non confirmé.');
  return data.row;
}
function checkedPath(claim: Claim, path: string) {
  const prefix = claim.competition_id + '/' + claim.id + '/';
  const id = path.slice(prefix.length);
  if (!path.startsWith(prefix) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('Preuve historique en quarantaine.');
  return id;
}
export async function openAppealAttachment(client: Client, claim: Claim, path: string) {
  checkedPath(claim, path);
  const { data, error } = await client.storage.from('phase384-appeal-evidence').createSignedUrl(path, 60);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Accès non autorisé.');
  window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
}
