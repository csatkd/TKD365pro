/** Civil dates, policy horizon 30 days, Côte d’Ivoire (UTC). No calendar-time drift. */
export function documentExpiry(date?:string|null,today=new Date().toISOString().slice(0,10)): {kind:'expired'|'due';days:number}|null {
  const parse=(value:string)=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return NaN;
    const timestamp=Date.parse(value+'T00:00:00Z');
    return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===value?timestamp:NaN;
  };
  if(!date)return null;
  const days=(parse(date)-parse(today))/86_400_000;
  return !Number.isFinite(days)||days>30?null:{kind:days<0?'expired':'due',days};
}
