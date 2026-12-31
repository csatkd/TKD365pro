import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const express=createRequire(new URL('../../artifacts/api-server/package.json',import.meta.url))('express');
const {createLegacyRouter}=await import('../../artifacts/api-server/src/legacy/router.ts');
const {legacyRoutes}=await import('../../artifacts/api-server/src/legacy/routeTable.ts');
const {setSupabaseClientFactory}=await import('../../artifacts/api-server/src/legacy/supabaseServer.ts');
const {requestContext}=await import('../../artifacts/api-server/src/legacy/requestContext.ts');
const {runWorkflowEffect}=await import('../../artifacts/api-server/src/legacy/workflowEffects.ts');
const {NextRequest}=await import('../../artifacts/api-server/src/legacy/next-server.ts');
const uuid=(prefix,n)=>prefix+'-0000-4000-8000-'+String(n).padStart(12,'0');
const competition=uuid('10000000',1), other=uuid('10000000',2), version='2027-01-01T10:00:00.000Z';
const identity=(n,role,extra={})=>({token:'fixture-'+n+'.e30.fixture',id:uuid('20000000',n),role,...extra});
const director=identity(1,'federation'), league=identity(2,'ligue'), club=identity(3,'club'), referee=identity(4,'arbitre');
const actors=new Map([director,league,club,referee].map(a=>[a.token,a]));
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});
const phaseTables=['competition_categories','athlete_competition_entries','kyorugi_registrations','kyorugi_final_results','poomsae_registrations','casse_registrations','competition_public_entries','competition_brackets','bracket_generation_sessions','poomsae_match_pairings','casse_match_pairings','tatami_match_slots','arbiter_availability_slots','poomsae_judge_assignments','kyorugi_matches','referee_bouts','kyorugi_match_pairings','casse_round_aggregates','competition_final_results','poomsae_final_results','poomsae_round_aggregates','casse_final_results','director_results_approvals','competition_workflow_states','competition_workflow_audit_log','club_medal_leaderboard','competition_archive_snapshots','competitions','profiles','notifications'];
const tables=new Map(phaseTables.map(t=>[t,[]]));
const put=(name,row)=>{const v={competition_id:competition,id:uuid('30000000',tables.get(name).length+1),...row};tables.get(name).push(v);return v;};
const state=put('competition_workflow_states',{phase:'draft',completed_steps:[],last_transition_at:version,last_transition_by:director.id,notes:null,federal_ranking_snapshotted:false});
put('competitions',{id:competition,name:'Compétition fictive Phase 27'});
const sentinel=put('competition_workflow_states',{competition_id:other,phase:'draft',completed_steps:[],last_transition_at:version});
let failedRead=null,failAudit=false,mutations=0;
const audit=()=>tables.get('competition_workflow_audit_log').filter(r=>r.from_step);
const events=new Map(), scoreSessions=new Map();
let rpcCalls=0;

// Deliberately separate from actual PostgreSQL RLS/RPC tests. This models only
// the SDK contract and deterministic fixture rows; unknown tables/methods fail.
function mockClient(actor){
  const profile=actor?{id:actor.id,role:actor.role,is_active:actor.active!==false,is_admin:false,is_super_admin:actor.role==='super_admin',is_independent_organizer:!!actor.independent}:null;
  return {
    auth:{getUser:async()=>actor&&!actor.expired?{data:{user:{id:actor.id,email:actor.id+'@example.invalid'}},error:null}:{data:{user:null},error:{message:'Expired synthetic session'}}},
    from(name){
      if(name!=='user_profiles'&&!tables.has(name))throw Error('Unknown fixture table '+name);
      let predicates=[],action='read',values,countOnly=false,one=false,limit=Infinity,orderBy=null;
      const query={
        select(_columns,opts){countOnly=opts?.head===true;return query;},
        eq(k,v){predicates.push(r=>r[k]===v);return query;},
        neq(k,v){predicates.push(r=>r[k]!==null&&r[k]!==undefined&&r[k]!==v);return query;},
        in(k,vs){predicates.push(r=>vs.includes(r[k]));return query;},
        ilike(k,v){predicates.push(r=>typeof r[k]==='string'&&r[k].toLowerCase()===v.toLowerCase());return query;},
        not(k,op,v){if(op==='in'){const arr=v.slice(1,-1).split(',');predicates.push(r=>!arr.includes(r[k]));}else if(op==='is')predicates.push(r=>r[k]!==v);else throw Error('Unknown not');return query;},
        or(filter){
          if(filter==='weigh_in_status.is.null,weigh_in_status.neq.passed')predicates.push(r=>r.weigh_in_status!=='passed');
          else if(filter==='status.is.null,status.not.in.(completed,cancelled)')predicates.push(r=>!['completed','cancelled'].includes(r.status));
          else throw Error('Unexpected filter '+filter);return query;
        },
        contains(k,v){predicates.push(r=>Object.entries(v).every(([a,b])=>r[k]?.[a]===b));return query;},
        is(k,v){predicates.push(r=>r[k]===v);return query;},
        order(k,{ascending=true}={}){orderBy=(a,b)=>(ascending?1:-1)*String(a[k]).localeCompare(String(b[k]));return query;},
        limit(n){limit=n;return query;},
        maybeSingle(){one=true;return query;},single(){one=true;return query;},
        insert(v){action='insert';values=v;return query;},update(v){action='update';values=v;return query;},delete(){action='delete';return query;},
        then(resolve,reject){return Promise.resolve().then(()=>{
          if(name===failedRead&&action==='read'||name==='competition_workflow_audit_log'&&action==='insert'&&failAudit)return {data:null,count:null,error:{message:'synthetic failure'}};
          const all=name==='user_profiles'?(profile?[profile]:[]):tables.get(name);
          let rows=all.filter(r=>predicates.every(p=>p(r)));
          if(action!=='read'){
            assert.ok(profile?.is_active&&['federation','ligue','super_admin'].includes(profile.role),'unauthorized fixture mutation');
            mutations++;
            if(action==='insert'){rows=(Array.isArray(values)?values:[values]).map(v=>put(name,v));}
            else if(action==='update')rows.forEach(r=>Object.assign(r,values));
            else for(const row of rows)all.splice(all.indexOf(row),1);
          }
          if(orderBy)rows.sort(orderBy);rows=rows.slice(0,limit);
          if(one&&rows.length>1)return {data:null,error:{message:'multiple rows'}};
          return {data:countOnly?null:structuredClone(one?rows[0]??null:rows),count:rows.length,error:null};
        }).then(resolve,reject);},
      };return query;
    },
    async rpc(name,args){
      if(name==='phase383_publication_ready')return {data:!!actor&&actor.active!==false&&['federation','ligue','super_admin'].includes(actor.role)&&tables.get('director_results_approvals').some(r=>r.competition_id===args.p_competition&&r.approval_status==='signed'&&!!r.signature_hash),error:null};
      assert.equal(name,'tkd365_submit_pss_v2');
      assert.ok(actor&&!actor.expired&&actor.active!==false&&(actor.role==='super_admin'||actor.role==='arbitre'&&!actor.independent));
      rpcCalls++;
      const old=events.get(args.p_event_id);
      if(old)return {data:old.actor===actor.id&&JSON.stringify(old.args)===JSON.stringify(args)?{outcome:'replayed',feed_id:args.p_event_id}:{outcome:'conflict'},error:null};
      const row=scoreSessions.get(actor.id);
      if(!row||args.p_competition_id!==competition||row.tatami!==args.p_tatami_number||row.match!==args.p_match_id||row.version!==args.p_expected_version)return {data:{outcome:'conflict'},error:null};
      events.set(args.p_event_id,{actor:actor.id,args:structuredClone(args)});row.version='2027-01-01T10:00:01.000Z';row.red=args.p_red_score;
      return {data:{outcome:'applied',feed_id:args.p_event_id},error:null};
    },
  };
}

test('Phase 27: real router, eight guarded transitions, local effect dispatch and progressive multi-account score traffic', {timeout:120000},async t=>{
  const effectCalls=[],restore=[];
  const effectNames=['/competition/auto-seed-brackets','/competition/auto-distribute-tatami','/email/competition-phase-transition','/competition/compute-club-rankings','/competition/compute-federal-rankings','/competition/workflow-step-notify'];
  const originalFetch=globalThis.fetch;
  // Only actual loopback HTTP, no provider, email, external link or live project.
  globalThis.fetch=async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    assert.equal(url.hostname,'127.0.0.1','unexpected external network attempt');
    return originalFetch(input,init);
  };
  const resetFactory=setSupabaseClientFactory(async token=>{
    const ctx=requestContext.getStore();
    const actual=token??ctx?.sbToken??ctx?.bearerToken??ctx?.cookies.find(c=>c.name==='fixture-auth')?.value;
    return mockClient(actors.get(actual));
  });
  for(const path of effectNames){
    const route=legacyRoutes.find(r=>r.path===path);assert.ok(route);const original=route.mod;restore.push(()=>{route.mod=original;});
    route.mod={POST:async req=>{
      const ctx=requestContext.getStore();const body=await req.json();
      assert.equal(ctx.origin,'https://tkd-365-pro.replit.app');assert.equal(new URL(req.url).hostname,'127.0.0.1');
      assert.equal(req.headers.get('host'),null);assert.equal(req.headers.get('x-forwarded-host'),null);
      assert.equal(body.competition_id,competition);
      const actor=actors.get(ctx.sbToken??ctx.bearerToken??ctx.cookies.find(c=>c.name==='fixture-auth')?.value);
      assert.ok(actor&&['federation','ligue'].includes(actor.role));effectCalls.push({path,actor:actor.id});
      if(path.endsWith('compute-club-rankings')){put('competition_workflow_audit_log',{transitioned_at:version,metadata:{action:'compute_club_rankings',clubs_count:1}});put('club_medal_leaderboard',{club_name:'CSA Synthétique',gold_medals:1,silver_medals:0,bronze_medals:0,total_points:7,rank_position:1});}
      if(path.endsWith('compute-federal-rankings'))state.federal_ranking_snapshotted=true;
      return json({success:true});
    }};
  }
  const app=express();app.use(express.json());app.use('/api',createLegacyRouter());
  const server=createServer(app);
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));restore.reverse().forEach(f=>f());resetFactory();globalThis.fetch=originalFetch;});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  const post=async(path,body,actor,mode='bearer')=>{
    const auth=mode==='cookie'?{cookie:'fixture-auth='+actor.token}:mode==='header'?{'x-sb-token':actor.token}:{authorization:'Bearer '+actor.token};
    const start=performance.now();
    const res=await originalFetch(origin+'/api'+path,{method:'POST',headers:{'content-type':'application/json',...auth,'x-forwarded-host':'untrusted.invalid'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    return {status:res.status,body:await res.json(),ms:performance.now()-start};
  };
  const transition=(phase,actor=director,mode='bearer',extra={})=>post('/competition/workflow-transition',{competition_id:competition,target_phase:phase,...extra},actor,mode);
  const rejected=async(phase,status,actor=director,mode='bearer',extra={})=>{
    const before=structuredClone(state),effects=effectCalls.length,audits=audit().length;
    const result=await transition(phase,actor,mode,extra);assert.equal(result.status,status,JSON.stringify(result.body));
    assert.deepEqual(state,before);assert.equal(effectCalls.length,effects);assert.equal(audit().length,audits);
    return result;
  };
  const progress=async(phase,actor=director,mode='bearer')=>{
    const before=audit().length,result=await transition(phase,actor,mode);
    assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.success,true);assert.equal(state.phase,phase);assert.equal(audit().length,before+1);
    assert.equal(audit().at(-1).transitioned_by,actor.id);return result.body;
  };
  assert.equal((await runWorkflowEffect(new NextRequest(origin),'/competition/auto-seed-brackets',{})).status,401);
  assert.equal((await runWorkflowEffect(new NextRequest(origin),'/competition/workflow-transition',{})).status,404);
  // Negative role and gate before every progression.
  await rejected('open',403,club);
  await rejected('open',422);
  put('competition_categories',{is_active:true});failedRead='competition_categories';await rejected('open',422);failedRead=null;
  await progress('open',director,'cookie');
  await rejected('closed',422);
  const entries=[put('athlete_competition_entries',{admin_approval_status:'pending',competition_type:'Kyorugi',weigh_in_status:null}),put('athlete_competition_entries',{admin_approval_status:'pending',competition_type:'Kyorugi',weigh_in_status:null})];
  await progress('closed',league,'header');
  await rejected('draws',422);entries.forEach(e=>e.admin_approval_status='approved');await rejected('draws',422);entries.forEach(e=>e.weigh_in_status='passed');
  await progress('draws');assert.ok(effectCalls.some(c=>c.path.endsWith('auto-seed-brackets')));
  await rejected('tatami',422);put('competition_brackets',{publication_status:'published'});
  await progress('tatami',director,'header');assert.ok(effectCalls.some(c=>c.path.endsWith('auto-distribute-tatami')));
  await rejected('scoring',422);
  const slot=put('tatami_match_slots',{tatami_number:1,slot_status:'scheduled'});await rejected('scoring',422);put('arbiter_availability_slots',{tatami_number:1,status:'disponible'});
  await progress('scoring');const match=put('kyorugi_matches',{match_status:'scheduled'});
  await rejected('results',422);match.match_status='completed';slot.slot_status='completed';
  await progress('results');assert.ok(effectCalls.some(c=>c.path.endsWith('compute-club-rankings')));
  await rejected('published',422);put('director_results_approvals',{approval_status:'signed',signature_hash:'fictional-signature',created_at:version});
  await rejected('published',422);
  const kyorugiRegistration=put('kyorugi_registrations',{registration_status:'approved',athlete_name:'Athlète synthétique',club_name:'CSA Synthétique'});
  put('kyorugi_final_results',{registration_id:kyorugiRegistration.id,category_name:'Senior -58kg',final_rank:1,medal:'gold',published_at:null});
  const winner=put('competition_final_results',{registration_id:kyorugiRegistration.id,category_name:'Senior -58kg',event_type:'Kyorugi',final_rank:1,medal:'gold',publish_status:'draft'});
  failAudit=true;const rolledBack=await rejected('published',500);assert.equal(rolledBack.body.recovery.status,'rolled_back');assert.equal(winner.publish_status,'draft');failAudit=false;
  await progress('published');assert.equal(winner.publish_status,'published');assert.equal(state.federal_ranking_snapshotted,true);
  // The dedicated Kyorugi result-publisher is a separate workflow from the phase transition.
  // Model its confirmed publication receipt before exercising the archive gate.
  tables.get('kyorugi_final_results').find(row=>row.registration_id===kyorugiRegistration.id).published_at=version;
  await rejected('archived',422);put('competition_archive_snapshots',{archived_at:version});
  await progress('archived');await rejected('results',400);assert.equal(sentinel.phase,'draft');
  assert.equal(audit().length,8);assert.deepEqual(state.completed_steps,['draft','open','closed','draws','tatami','scoring','results','published']);
  assert.equal(effectNames.every(name=>effectCalls.some(c=>c.path===name)),true);
  console.log('PHASE27_WORKFLOW_PASSED',JSON.stringify({transitions:audit().length,effects:effectCalls.length,scope:'real handlers and route policies; synthetic SDK rows and downstream effects'}));

  const reports=[];
  const pss=(a,payload)=>post('/pss/webhook',payload,a);
  const mkPayload=(a,idx,stage)=>({event_id:uuid('40000000',stage*1000+idx),competition_id:competition,tatami_number:idx+1,match_id:uuid('50000000',stage*1000+idx),expected_session_version:version,round_number:1,pss_source:'manual',red_score:4,blue_score:1,red_gam_jeom:0,blue_gam_jeom:0});
  for(const size of [25,50,100]){
    const all=Array.from({length:size},(_,idx)=>{
      const group=idx%5;
      const actor=identity(size*1000+idx,group===0?(idx%10===0?'arbitre':'super_admin'):group===1?'arbitre':group===2?'club':group===3?'athlete':'arbitre',{expired:group===4});
      actors.set(actor.token,actor);const payload=mkPayload(actor,idx,size);
      scoreSessions.set(actor.id,{tatami:payload.tatami_number,match:payload.match_id,version});
      if(group===1)payload.competition_id=other;
      return {actor,payload,expected:[200,409,403,403,401][group]};
    });
    const before=rpcCalls,beforeEvents=events.size,started=performance.now();
    const received=await Promise.all(all.map(async({actor,payload,expected})=>{
      const result=await pss(actor,payload);assert.equal(result.status,expected,JSON.stringify(result.body));assert.equal(result.body.synchronized===true,expected===200);
      if(expected===200)assert.equal(result.body.feed_id,payload.event_id);
      return result;
    }));
    assert.equal(events.size-beforeEvents,size/5);assert.equal(rpcCalls-before,size*2/5,'denied accounts must not reach RPC');
    const first=all[0];const replay=await pss(first.actor,first.payload);assert.equal(replay.status,200);assert.equal(replay.body.replayed,true);assert.equal(events.size-beforeEvents,size/5);
    const altered=await pss(first.actor,{...first.payload,red_score:8});assert.equal(altered.status,409);
    const elapsed=Math.round(performance.now()-started);const timings=received.map(x=>x.ms).sort((a,b)=>a-b);
    const counts=Object.fromEntries([200,401,403,409].map(status=>[status,received.filter(r=>r.status===status).length]));
    reports.push({accounts:size,requests:size,counts,unexpected:0,p50Ms:Math.round(timings[Math.ceil(size*.5)-1]),p95Ms:Math.round(timings[Math.ceil(size*.95)-1]),elapsedMs:elapsed});
  }
  assert.ok(mutations>0);
  const out=fileURLToPath(new URL('../../quality-results/full/',import.meta.url));
  await mkdir(out,{recursive:true});await writeFile(out+'/phase27-load.json',JSON.stringify({scope:'local HTTP; synthetic SDK, database and score RPC',reports,publication:'blocked'},null,2)+'\n');
  console.log('PHASE27_PROGRESSIVE_LOAD_PASSED',JSON.stringify(reports));
});
