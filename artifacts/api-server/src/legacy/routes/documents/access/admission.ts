/** Per-process, fixed bounds; no permanent identity records or unbounded queue. */
export class DocumentBusyError extends Error {}
export class DocumentAdmission {
  private readonly active = new Map<string,number>();
  private reserved=0;
  private readonly maxActive:number;
  private readonly maxBytes:number;
  constructor(maxActive=2,maxBytes=60*1024*1024) {
    if(!Number.isSafeInteger(maxActive)||maxActive<1||!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error('Invalid admission bounds');
    this.maxActive=maxActive;this.maxBytes=maxBytes;
  }
  acquire(principal:string, maxBytes:number):()=>void {
    if(!principal||!Number.isSafeInteger(maxBytes)||maxBytes<1)throw Error('Invalid admission request');
    if(this.active.has(principal)||this.active.size>=this.maxActive||this.reserved+maxBytes>this.maxBytes)throw new DocumentBusyError('Document service busy');
    this.active.set(principal,maxBytes);this.reserved+=maxBytes;
    let released=false;
    return ()=>{
      if(released)return;
      released=true;
      this.active.delete(principal);this.reserved-=maxBytes;
    };
  }
  snapshot(){return {active:this.active.size,reservedBytes:this.reserved};}
}

/**
 * The lease covers the byte buffer through HTTP delivery, not just the AV.
 * No full second copy. Abort a stalled stream and release admission; exact
 * bytes are emitted in bounded chunks with backpressure.
 */
export function inspectedByteStream(bytes:Buffer,release:()=>void,timeoutMs=120_000):ReadableStream<Uint8Array> {
  let position=0, timer:ReturnType<typeof setTimeout>|undefined, complete=false;
  const finish=()=>{
    if(complete)return;complete=true;
    if(timer)clearTimeout(timer);
    release();
  };
  return new ReadableStream<Uint8Array>({
    start(controller){
      timer=setTimeout(()=>{if(!complete){finish();controller.error(Error('Document delivery timed out'));}},timeoutMs);
    },
    pull(controller){
      if(complete)return;
      const next=Math.min(bytes.length,position+64*1024);
      if(position<next)controller.enqueue(new Uint8Array(bytes.buffer,bytes.byteOffset+position,next-position));
      position=next;
      if(position===bytes.length){controller.close();finish();}
    },
    cancel(){finish();},
  },{highWaterMark:0});
}

/** Deadline for Auth/PostgREST/signature calls only, separate from file streaming. */
export const documentControlFetch:typeof fetch=(input,init)=>{
  const signals=[AbortSignal.timeout(10_000)];
  if(input instanceof Request)signals.push(input.signal);
  if(init?.signal)signals.push(init.signal);
  return fetch(input,{...init,redirect:'error',signal:AbortSignal.any(signals)});
};
