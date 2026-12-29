import { createClient as createStorageClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { validateDocumentRequest, type RequestDocument } from './validation';
import { decideDocumentAccess } from './decision';
import { DocumentSizeError, failedInspection, inspectDocument, maxDocumentBytes, readBoundedResponse, type CheckedDocument } from './inspection';
import { scannerEndpoint, scanWithClamd } from './clamd';
import { DocumentAdmission, inspectedByteStream, documentControlFetch } from './admission';

const securityHeaders={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"};
const reply=(status:number,body:object)=>NextResponse.json(body,{status,headers:{...securityHeaders,...(status===429?{'Retry-After':'2','X-TKD365-Document-Busy':'1'}:{})}});
const admission=new DocumentAdmission();

/** Session and scoped RPC precede any privileged Storage access. */
export async function POST(req: NextRequest): Promise<Response> {
  const input=validateDocumentRequest(await req.json().catch(()=>null));
  if(!input) return reply(400,{success:false,error:'Référence documentaire invalide.'});
  const token=req.headers.get('authorization')?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if(!token||token.split('.').length!==3) return reply(401,{success:false,error:'Session requise.'});
  const lease:{release?:()=>void}={};
  let principal: string|undefined;
  try {
    const userClient=await createClient(token,documentControlFetch);
    const project=process.env.SUPABASE_URL;
    const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
    const endpoint=scannerEndpoint(process.env);
    const privileged=()=>{
      if(!project||!serviceKey)throw Error('Document service unavailable');
      return createStorageClient(project,serviceKey,{auth:{autoRefreshToken:false,persistSession:false},global:{fetch:documentControlFetch}});
    };
    const location=(d:RequestDocument)=>({p_bucket:d.bucket,p_path:d.path});
    const result=await decideDocumentAccess(input,token,{
      verifySession:async token=>{
        const {data,error}=await userClient.auth.getUser(token);
        principal=!error&&typeof data?.user?.id==='string'?data.user.id:undefined;
        return !!principal;
      },
      isConfigured:()=>!!project&&!!serviceKey,
      authorize:async input=>{
        const {data,error}=await userClient.rpc('phase23_request_document_access',{
          p_bucket:input.bucket,p_path:input.path,p_delete:input.action==='delete',
        });
        return !error&&data===true;
      },
      inspect:async input=>{
        // Acquired after the authenticated scoped grant. No queue or privileged
        // file access for over-capacity requests. Lease follows the response.
        if(!principal)return null;
        lease.release=admission.acquire(principal,maxDocumentBytes(input.bucket));
        const admin=privileged();
        const {data:state,error:stateError}=await admin.rpc('phase25_document_state',location(input));
        if(stateError||!state||typeof state.object_id!=='string'||state.deletion_pending!==false)return null;
        if(state.quarantined===true)return {inspection:{status:'quarantined',reason:'format',sha256:null,size:null,mime:null}};
        let checked:CheckedDocument;
        if(!endpoint)checked={inspection:failedInspection('scanner')};
        else {
          try{
            // This short-lived link is INTERNAL ONLY. Never send it to the caller.
            const {data,error}=await admin.storage.from(input.bucket).createSignedUrl(input.path,60);
            if(error||!data?.signedUrl||!project)throw Error('Storage unavailable');
            const url=new URL(data.signedUrl);
            if(url.protocol!=='https:'||url.origin!==new URL(project).origin||!url.pathname.startsWith('/storage/v1/object/sign/'))throw Error('Storage origin rejected');
            const download=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25_000),headers:{'Accept-Encoding':'identity'}});
            const bytes=await readBoundedResponse(download,maxDocumentBytes(input.bucket));
            checked=await inspectDocument(input,bytes,b=>scanWithClamd(b,endpoint));
          }catch(error){
            checked={inspection:failedInspection(error instanceof DocumentSizeError?'size':'storage')};
          }
        }
        const facts=checked.inspection;
        // The RPC rejects an object changed/deleted during inspection; a quarantined
        // object cannot be relabelled clean by a later scan of the same object ID.
        const {data:recorded,error:recordError}=await admin.rpc('phase25_record_inspection',{
          ...location(input),p_object_id:state.object_id,p_status:facts.status,p_reason:facts.reason,
          p_sha256:facts.sha256,p_size:facts.size,p_mime:facts.mime,
        });
        return recordError||recorded!==true?null:checked;
      },
      remove:async input=>{
        const admin=privileged();
        const {data:state,error}=await admin.rpc('phase25_document_state',location(input));
        if(error||!state||typeof state.object_id!=='string'||state.quarantined!==false)return false;
        const {data:reserved,error:reserveError}=await admin.rpc('phase25_reserve_deletion',{...location(input),p_object_id:state.object_id});
        if(reserveError||reserved!==true)return false;
        const removed=await admin.storage.from(input.bucket).remove([input.path]);
        return !removed.error&&!!removed.data?.length;
      },
    });
    if(!result.document)return reply(result.status,result.body);
    // Delivers exactly the byte buffer inspected; no second download, no
    // signed URL, no storage credentials and no external browser navigation.
    const {bytes,mime}=result.document;
    if(!lease.release)return reply(503,{success:false,error:'Contrôle documentaire indisponible.'});
    const stream=inspectedByteStream(bytes,lease.release);
    const response=new Response(stream,{status:200,headers:{
      ...securityHeaders,'Content-Type':mime,'Content-Length':String(bytes.length),'Content-Disposition':'attachment',
      'X-TKD365-Document':'inspected',
    }});
    lease.release=undefined; // stream owns the lease until consumed/cancelled/timed out
    return response;
  }catch{return reply(503,{success:false,error:'Service documentaire indisponible.'});}
  finally{lease.release?.();}
}
