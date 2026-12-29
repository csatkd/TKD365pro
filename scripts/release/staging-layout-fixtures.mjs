// Synthetic structural test values only. Never return real credentials.
import { emptyTopology } from './staging-isolation.mjs';
export function syntheticLayout(revision,target){
 const topology=emptyTopology(revision,target);
 topology.staging={site:'https://staging.example.invalid',projectRef:'stagingabc1234567890'};
 topology.production={site:'https://production.example.invalid',projectRef:'productabc1234567890'};
 topology.restore={projectRef:'restoreabc1234567890'};
 for(const name of ['staging','production'])topology.hosting[name]={account:'tkd365-'+name,webRoot:'/srv/tkd365-'+name+'/web',apiRoot:'/srv/tkd365-'+name+'/api',secretRoot:'/etc/tkd365-'+name+'/secrets',backupRoot:'/var/lib/tkd365-'+name+'/backups'};
 const project='https://'+topology.staging.projectRef+'.supabase.co',site=topology.staging.site,pub='sb_publishable_syntheticPublic0123456789abc',priv='sb_secret_syntheticServer0123456789abc';
 const web={NODE_ENV:'production',PORT:'5199',BASE_PATH:'/',VITE_SITE_URL:site,VITE_SUPABASE_URL:project,VITE_SUPABASE_ANON_KEY:pub};
 const api={TKD365_ENVIRONMENT:'staging',NODE_ENV:'production',PORT:'5199',SITE_URL:site,CORS_ORIGINS:site,SUPABASE_URL:project,TKD365_EXPECTED_SUPABASE_ORIGIN:project,SUPABASE_ANON_KEY:pub,SUPABASE_SERVICE_ROLE_KEY:priv,TKD365_BIND_HOST:'127.0.0.1',TKD365_CLAMD_SOCKET:'/run/clamav/clamd.ctl',TKD365_SHUTDOWN_GRACE_MS:'150000'};
 return {topology,web,api};
}
export const asStrictEnv=obj=>Object.entries(obj).map(([k,v])=>k+'='+v).join('\n')+'\n';
