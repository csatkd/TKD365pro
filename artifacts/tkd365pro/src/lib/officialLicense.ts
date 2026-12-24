import { createClient } from '@/lib/supabase/client';

export interface IssuedOfficialLicense {
  license_number: string;
  issued_at: string;
  valid_until: string | null;
}

export async function issueNextOfficialLicenseNumber(): Promise<string> {
  const supabase = createClient();
  const { data, error } = await (supabase as any).rpc('next_official_tkd_license_number');
  if (error) throw new Error(error.message || 'Impossible d’attribuer le numéro de licence.');
  if (typeof data !== 'string' || !/^TKD-\d{4}-\d{6,}$/.test(data)) {
    throw new Error('Le système a renvoyé un numéro de licence invalide.');
  }
  return data;
}

export async function issueOfficialLicenseForRegistration(
  registrationId: string
): Promise<IssuedOfficialLicense> {
  const supabase = createClient();
  const { data, error } = await (supabase as any).rpc('issue_license_for_approved_registration', {
    p_registration_id: registrationId,
  });
  if (error) throw new Error(error.message || 'Impossible d’attribuer la licence après validation.');

  if (
    !data ||
    typeof data.license_number !== 'string' ||
    typeof data.issued_at !== 'string' ||
    (data.valid_until !== null && typeof data.valid_until !== 'string')
  ) {
    throw new Error('Le système a renvoyé des informations de licence incomplètes.');
  }

  return data as IssuedOfficialLicense;
}
