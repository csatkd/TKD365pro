import { createConnection, type Socket } from 'node:net';

type Endpoint = {path:string} | {host:'127.0.0.1';port:number};
type Verdict = 'clean' | 'infected' | 'unavailable';
export function scannerEndpoint(env: NodeJS.ProcessEnv): Endpoint | null {
  // Prefer a permission-restricted Unix socket. TCP is allowed ONLY on loopback.
  if(env.TKD365_CLAMD_SOCKET) {
    const path=env.TKD365_CLAMD_SOCKET;
    return /^\/[A-Za-z0-9/_.-]+$/.test(path) && !path.split('/').includes('..') ? {path} : null;
  }
  const port=env.TKD365_CLAMD_LOCAL_PORT;
  if(!port || !/^\d{1,5}$/.test(port) || Number(port)<1 || Number(port)>65535) return null;
  return {host:'127.0.0.1',port:Number(port)};
}
export function parseClamdVerdict(line: string): Verdict {
  if(line==='stream: OK\0') return 'clean';
  if(/^stream: [^\x00\r\n]+ FOUND\x00$/.test(line)) return 'infected';
  return 'unavailable';
}
/** clamd INSTREAM: no filenames, credentials, or external upload service. */
export function scanWithClamd(bytes: Buffer, endpoint: Endpoint, timeoutMs=25_000): Promise<Verdict> {
  return new Promise(resolve=>{
    let socket: Socket | undefined, done=false, reply=Buffer.alloc(0), sent=false;
    const finish=(verdict: Verdict)=>{ if(done)return; done=true; clearTimeout(timer); socket?.destroy(); resolve(verdict); };
    const timer=setTimeout(()=>finish('unavailable'),timeoutMs);
    try { socket=createConnection(endpoint); } catch { finish('unavailable'); return; }
    socket.on('error',()=>finish('unavailable'));
    socket.on('close',()=>finish('unavailable'));
    socket.on('data',chunk=>{
      if(done)return;
      if(typeof chunk==='string'){finish('unavailable');return;}
      reply=Buffer.concat([reply,chunk]);
      if(reply.length>4096){finish('unavailable');return;}
      if(reply.includes(0)){
        const verdict=parseClamdVerdict(reply.toString('utf8'));
        finish(verdict==='clean'&&!sent?'unavailable':verdict);
      }
    });
    // Sequential writes with backpressure; data listener remains active if the
    // daemon reports a limit/error before consuming the full stream.
    const write=(chunk: Buffer)=>new Promise<void>((resolveWrite,reject)=>{
      if(done||!socket){reject(Error('scan closed'));return;}
      socket.write(chunk,err=>err?reject(err):resolveWrite());
    });
    socket.once('connect',async()=>{
      try {
        await write(Buffer.from('zINSTREAM\0'));
        for(let p=0;p<bytes.length;p+=64*1024){
          const chunk=bytes.subarray(p,p+64*1024), header=Buffer.alloc(4);
          header.writeUInt32BE(chunk.length);
          await write(header); await write(chunk);
        }
        // Accept clean only once the full file and end marker were queued.
        sent=true; await write(Buffer.alloc(4));
      } catch { finish('unavailable'); }
    });
  });
}
