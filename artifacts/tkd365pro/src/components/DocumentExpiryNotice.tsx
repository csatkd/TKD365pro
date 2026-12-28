import { documentExpiry } from '@/lib/documentExpiry';
export default function DocumentExpiryNotice({date}:{date?:string|null}){
  const expiry=documentExpiry(date);
  if(!expiry)return null;
  return <p className={`text-xs font-medium mt-1 ${expiry.kind==='expired'?'text-red-700':'text-amber-700'}`}>
    {expiry.kind==='expired'?'Échéance dépassée — renouvellement requis.':expiry.days===0?'Expire aujourd’hui — anticipez le renouvellement.':`Renouvellement à prévoir dans ${expiry.days} j.`}
  </p>;
}
