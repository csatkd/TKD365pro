// Intended for an operator-controlled local monitoring job, never a public
// dashboard. No arbitrary target, redirect, credential in URL or mutation.
const allowedPort=value=>/^\d{1,5}$/.test(value)&&Number(value)>0&&Number(value)<=65535;
try{
  const [flag,port,...extra]=process.argv.slice(2);
  const token=process.env.TKD365_OPS_TOKEN;
  if(flag!=='--loopback-port'||!port||!allowedPort(port)||extra.length||!token||! /^[A-Za-z0-9_-]{43,128}$/.test(token))throw Error('Invalid probe configuration');
  const base='http://127.0.0.1:'+port;
  const fetchOptions={signal:AbortSignal.timeout(5000),redirect:'error'};
  const [health,ready,metrics]=await Promise.all([
    fetch(base+'/api/healthz',fetchOptions),fetch(base+'/api/readyz',fetchOptions),
    fetch(base+'/api/ops/metrics',{...fetchOptions,headers:{Authorization:'Bearer '+token}}),
  ]);
  if(!health.ok||!metrics.ok)throw Error('Unconfirmed liveness or metrics');
  const data=await metrics.json(),readiness=await ready.json(),alive=await health.json();
  if(alive.status!=='ok'||data.scope!=='local-process'||readiness.scope!=='local-process'||!Array.isArray(data.alerts))throw Error('Invalid probe response');
  // Print fixed fields and known alert codes only. Never mirror untrusted payloads.
  const groups=new Set(['auth','documents','scores','competition','email','system','other','process']);
  const codes=new Set(['PROCESS_DRAINING','SERVER_ERROR_RATE','THROTTLE_RATE','ABORT_RATE','SLOW_RESPONSES']);
  const alerts=data.alerts.filter(a=>codes.has(a?.code)&&groups.has(a?.group)&&['warning','critical'].includes(a?.level)&&Number.isSafeInteger(a?.sample)).map(({code,group,level,sample})=>({code,group,level,sample}));
  if(alerts.length!==data.alerts.length)throw Error('Invalid alert format');
  const accepting=ready.status===200&&readiness.status==='ready'&&data.accepting===true;
  console.log(JSON.stringify({scope:'local-process-only',alive:true,accepting,alerts,dependencies:'not-checked'}));
  if(!accepting||alerts.length)process.exitCode=2;
}catch{
  console.error('Contrôle local non confirmé ; vérifier le processus et les preuves de dépendances. Aucun secret affiché.');
  process.exitCode=1;
}
