type Action='read'|'inspect'|'delete';
const busy=(res:Response)=>res.status===429&&res.headers.get('X-TKD365-Document-Busy')==='1';
export function waitForRetry(ms:number,signal?:AbortSignal):Promise<void>{
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(signal.reason);return;}
    const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(signal?.reason);};
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);
    signal?.addEventListener('abort',abort,{once:true});
  });
}
/** Retrying explicit local admission only, never ambiguous failures or deletes. */
export async function requestWithDocumentRetry(
  action:Action,send:()=>Promise<Response>,signal?:AbortSignal,
  wait:(ms:number,signal?:AbortSignal)=>Promise<void>=waitForRetry,
):Promise<Response>{
  for(let attempt=0;;attempt++){
    signal?.throwIfAborted();
    const res=await send();
    if(!busy(res)||action==='delete'||attempt>=2)return res;
    await res.body?.cancel().catch(()=>{});
    const header=res.headers.get('Retry-After')??'';
    const seconds=/^[1-5]$/.test(header)?Number(header):2;
    await wait(seconds*1000,signal);
  }
}

type Pending={run:()=>void;abort:()=>void;signal?:AbortSignal};
/** Background portraits only: one active, at most 32 waiting, cancel stale rows. */
export class PrivatePreviewQueue {
  private active=false;
  private pending:Pending[]=[];
  private readonly maxPending:number;
  constructor(maxPending=32){if(!Number.isSafeInteger(maxPending)||maxPending<1)throw Error('Invalid preview bound');this.maxPending=maxPending;}
  run<T>(task:()=>Promise<T>,signal?:AbortSignal):Promise<T>{
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(signal.reason);return;}
      if(this.pending.length>=this.maxPending&&this.active){reject(Error('Prévisualisations en attente'));return;}
      const item:Pending={
        signal,
        abort:()=>{
          const i=this.pending.indexOf(item);
          if(i>=0){this.pending.splice(i,1);reject(signal?.reason);}
        },
        run:()=>{
          signal?.removeEventListener('abort',item.abort);
          if(signal?.aborted){reject(signal.reason);this.pump();return;}
          this.active=true;
          Promise.resolve().then(task).then(resolve,reject).finally(()=>{this.active=false;this.pump();});
        },
      };
      signal?.addEventListener('abort',item.abort,{once:true});
      this.pending.push(item);this.pump();
    });
  }
  private pump(){if(!this.active)this.pending.shift()?.run();}
}
export const privatePreviewQueue=new PrivatePreviewQueue();
