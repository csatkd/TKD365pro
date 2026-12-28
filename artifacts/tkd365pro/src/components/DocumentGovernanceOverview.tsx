import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ShieldCheck, RefreshCw } from 'lucide-react';

const indicators=[
  ['clean','Contrôlées','emerald'],['quarantined','Isolées','red'],['unavailable','Contrôle indisponible','amber'],
  ['uninspected','Non contrôlées','navy'],['deletion_pending','Suppression à confirmer','amber'],
  ['duplicate_groups','Groupes de doublons','amber'],['legacy_references','Références historiques','amber'],
  ['missing_references','Références sans objet','red'],['medical_expired','Certificats expirés','red'],
  ['medical_due','Certificats à renouveler ≤ 30 j','amber'],['license_expired','Licences expirées','red'],
  ['license_due','Licences à renouveler ≤ 30 j','amber'],['retention_review','Isolements à revoir (> 30 j)','amber'],
] as const;
type Overview=Record<typeof indicators[number][0],number>;
const styles={emerald:'bg-emerald-50 text-emerald-700',red:'bg-red-50 text-red-700',amber:'bg-amber-50 text-amber-700',navy:'bg-navy-50 text-navy-700'};
export default function DocumentGovernanceOverview(){
  const [data,setData]=useState<Overview|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const load=async()=>{
    setBusy(true);setError(false);setData(null);
    try{
      const {data,error}=await createClient().rpc('phase25_document_overview');
      if(error||!data||typeof data!=='object'||indicators.some(([key])=>typeof data[key]!=='number'||!Number.isSafeInteger(data[key])||data[key]<0))throw Error('Indisponible');
      setData(data as Overview);
    }catch{setError(true);}finally{setBusy(false);}
  };
  return <section className="bg-white border border-navy-100 rounded-xl p-4 mb-6">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div>
        <h2 className="font-700 text-navy-900 flex items-center gap-2"><ShieldCheck size={18} className="text-primary-600"/> Gouvernance documentaire</h2>
        <p className="text-xs text-navy-500">Contrôles techniques, échéances et anomalies. Agrégats sans données personnelles.</p>
      </div>
      <button onClick={load} disabled={busy} className="flex items-center gap-2 px-3 py-2 rounded-xl border border-navy-200 text-sm text-navy-700"><RefreshCw size={14} className={busy?'animate-spin':''}/>{busy?'Chargement…':'Actualiser'}</button>
    </div>
    {error&&<p role="alert" className="text-sm text-red-600 mt-3">Indicateurs indisponibles. Vérifier la configuration de la phase 25.</p>}
    {data&&<div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">{indicators.map(([key,label,color])=>
      <div key={key} className={`rounded-xl p-3 ${styles[color]}`}>
        <p className="text-xs font-500">{label}</p><p className="text-2xl font-800">{data[key].toLocaleString('fr-FR')}</p>
      </div>)}</div>}
    {data&&<p className="text-xs text-navy-500 mt-3">Contrôle technique ≠ validation administrative ou médicale. Les doublons ne sont jamais fusionnés automatiquement. La revue de conservation n’efface aucun document.</p>}
  </section>;
}
