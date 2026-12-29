import { createHash, timingSafeEqual } from 'node:crypto';

/** Fixed, non-identifying categories; never use a raw URL as a label. */
export const trafficGroups = ['auth','documents','scores','competition','email','system','other'] as const;
export type TrafficGroup = typeof trafficGroups[number];
export function trafficGroup(url: string): TrafficGroup {
  const path=url.split('?')[0].toLowerCase();
  if(/^\/api\/auth(?:\/|$)|^\/api\/staff\/(?:send-verification|confirm-verification)(?:\/|$)/.test(path))return 'auth';
  if(path==='/api/public/verify-document')return 'documents';
  if(/^\/api\/documents(?:\/|$)/.test(path))return 'documents';
  if(/^\/api\/(?:pss|bracket)(?:\/|$)|^\/api\/competition\/(?:score-|auto-advance-bracket)/.test(path))return 'scores';
  if(/^\/api\/competition(?:\/|$)/.test(path))return 'competition';
  if(/^\/api\/email(?:\/|$)/.test(path))return 'email';
  if(/^\/api\/(?:healthz|readyz|ops)(?:\/|$)/.test(path)||path==='/api'||path==='/api/')return 'system';
  return 'other';
}

export const latencyBoundsMs = [50,100,250,500,1000,2500,5000,15000,60000] as const;
type Counter = {completed:number;aborted:number;serverErrors:number;clientErrors:number;conflicts:number;throttled:number;latency:number[]};
type Window = {minute:number;groups:Record<TrafficGroup,Counter>};
const counter=():Counter=>({completed:0,aborted:0,serverErrors:0,clientErrors:0,conflicts:0,throttled:0,latency:Array(latencyBoundsMs.length+1).fill(0)});
const newGroups=()=>Object.fromEntries(trafficGroups.map(group=>[group,counter()])) as Record<TrafficGroup,Counter>;
const WINDOW_MINUTES=5;

/** Last five minute buckets, fixed cardinality; only completed/aborted requests
 * are sampled. This is per process and not an audit log or dependency probe. */
export class OperationalMetrics {
  private windows: (Window|undefined)[]=Array(WINDOW_MINUTES);
  private inFlight=0;
  private readonly now:()=>number;
  constructor(now:()=>number=Date.now){this.now=now;}
  begin(group:TrafficGroup,startedAt=this.now()): (status:number,aborted?:boolean)=>void {
    this.inFlight++;
    let done=false;
    return (status,aborted=false)=>{
      if(done)return;done=true;this.inFlight=Math.max(0,this.inFlight-1);
      const now=this.now(),minute=Math.floor(now/60000),index=((minute%WINDOW_MINUTES)+WINDOW_MINUTES)%WINDOW_MINUTES;
      let win=this.windows[index];
      if(win?.minute!==minute){win={minute,groups:newGroups()};this.windows[index]=win;}
      const value=win.groups[trafficGroups.includes(group)?group:'other'];
      if(aborted){value.aborted++;return;}
      value.completed++;
      if(status>=500)value.serverErrors++;
      else if(status>=400)value.clientErrors++;
      if(status===409)value.conflicts++;
      if(status===429)value.throttled++;
      const duration=Math.max(0,now-startedAt);
      const found=latencyBoundsMs.findIndex(bound=>duration<=bound);
      value.latency[found<0?latencyBoundsMs.length:found]++;
    };
  }
  snapshot(){
    const minute=Math.floor(this.now()/60000),groups=newGroups();
    for(const win of this.windows){
      if(!win||win.minute>minute||win.minute<minute-WINDOW_MINUTES+1)continue;
      for(const group of trafficGroups){
        const source=win.groups[group],target=groups[group];
        target.completed+=source.completed;target.aborted+=source.aborted;target.serverErrors+=source.serverErrors;
        target.clientErrors+=source.clientErrors;target.conflicts+=source.conflicts;target.throttled+=source.throttled;
        for(let i=0;i<target.latency.length;i++)target.latency[i]+=source.latency[i];
      }
    }
    return {windowMinutes:WINDOW_MINUTES,inFlight:this.inFlight,latencyBoundsMs:[...latencyBoundsMs],groups};
  }
}

/** Local process lifecycle, independent of Supabase and scanner readiness. */
export class LocalReadiness {
  private draining=false;
  beginDrain(){if(this.draining)return false;this.draining=true;return true;}
  get accepting(){return !this.draining;}
}
export const localReadiness=new LocalReadiness();
export const operationalMetrics=new OperationalMetrics();

/** Deliberately disabled by default; only strong-format operator tokens.
 * Accept no query-string token and no forwarded-IP based authentication. */
export function opsTokenAllowed(configured:string|undefined,header:string|undefined,peer:string|undefined){
  if(!configured||! /^[A-Za-z0-9_-]{43,128}$/.test(configured))return false;
  if(!peer||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer))return false;
  const candidate=header?.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1];
  if(!candidate)return false;
  const left=createHash('sha256').update(configured).digest(),right=createHash('sha256').update(candidate).digest();
  return timingSafeEqual(left,right);
}

/** No arbitrary error object or body from parser/provider exceptions in logs. */
export function safeApiError(status:number,code:string,requestId:string){
  return {status,code,requestId};
}

type RateBucket={startedAt:number;count:number;expiresAt:number};
export class BoundedRateLimitStore {
  private readonly buckets=new Map<string,RateBucket>();
  private readonly maxBuckets:number;
  private nextSweep=0;
  constructor(maxBuckets=20000){if(!Number.isSafeInteger(maxBuckets)||maxBuckets<1)throw Error('Invalid rate-limit capacity');this.maxBuckets=maxBuckets;}
  sweep(now:number){for(const [key,bucket] of this.buckets)if(bucket.expiresAt<=now)this.buckets.delete(key);this.nextSweep=now+1000;}
  consume(key:string,now:number,windowMs:number,max:number){
    let bucket=this.buckets.get(key);
    if(bucket&&bucket.expiresAt<=now){this.buckets.delete(key);bucket=undefined;}
    if(!bucket){
      if(this.buckets.size>=this.maxBuckets&&now>=this.nextSweep)this.sweep(now);
      if(this.buckets.size>=this.maxBuckets)return {allowed:false,remaining:0,resetAt:Math.ceil((now+5000)/1000),retryAfter:5,capacity:true};
      bucket={startedAt:now,count:0,expiresAt:now+windowMs};this.buckets.set(key,bucket);
    }
    bucket.count=Math.min(max+1,bucket.count+1);
    return {allowed:bucket.count<=max,remaining:Math.max(0,max-bucket.count),resetAt:Math.ceil(bucket.expiresAt/1000),retryAfter:Math.max(1,Math.ceil((bucket.expiresAt-now)/1000)),capacity:false};
  }
  get size(){return this.buckets.size;}
}

/** Initial operational thresholds, not an SLA. Require a minimum sample
 * before interpreting a ratio or histogram; conflicts alone are not errors. */
export function evaluateOperationalAlerts(snapshot:ReturnType<OperationalMetrics['snapshot']>,accepting:boolean) {
  const alerts:{code:string;group:TrafficGroup|'process';level:'warning'|'critical';sample:number}[]=[];
  if(!accepting)alerts.push({code:'PROCESS_DRAINING',group:'process',level:'warning',sample:0});
  for(const group of trafficGroups){
    const c=snapshot.groups[group];
    const sample=c.completed+c.aborted;
    if(sample<20)continue;
    if(c.completed>=20&&c.serverErrors/c.completed>=.05)alerts.push({code:'SERVER_ERROR_RATE',group,level:'critical',sample});
    if(c.completed>=20&&c.throttled/c.completed>=.1)alerts.push({code:'THROTTLE_RATE',group,level:'warning',sample});
    if(c.aborted/sample>=.1)alerts.push({code:'ABORT_RATE',group,level:'warning',sample});
    const within2500=c.latency.slice(0,latencyBoundsMs.indexOf(2500)+1).reduce((a,b)=>a+b,0);
    if(c.completed>=20&&within2500/c.completed<.95)alerts.push({code:'SLOW_RESPONSES',group,level:'warning',sample});
  }
  return alerts;
}
