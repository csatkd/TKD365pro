export type PublicLicenseVerification =
  | { status:'unavailable' }
  | { status:'verified'; period:'not_started'|'elapsed'|'within_dates'; current_entitlement_verified:false };

// Strict allowlist. Do not display personal data even if a server returns extra fields.
export function validatePublicLicenseVerification(value:unknown):PublicLicenseVerification {
  if(!value || typeof value!=='object' || Array.isArray(value))throw Error('Invalid verification response');
  const x=value as Record<string,unknown>;
  if(x.status==='unavailable' && Object.keys(x).length===1)return {status:'unavailable'};
  if(x.status==='verified' && Object.keys(x).length===3 && x.current_entitlement_verified===false &&
     (x.period==='not_started'||x.period==='elapsed'||x.period==='within_dates'))return {status:'verified',period:x.period,current_entitlement_verified:false};
  throw Error('Invalid verification response');
}
