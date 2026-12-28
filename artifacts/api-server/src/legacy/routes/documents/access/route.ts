import { createClient as createStorageClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { validateDocumentRequest } from './validation';

const reply = (status: number, body: object) => NextResponse.json(body, {
  status, headers: {'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer'},
});

/** All signed links are issued by this server, never by an untrusted browser. */
export async function POST(req: NextRequest): Promise<Response> {
  const input = validateDocumentRequest(await req.json().catch(() => null));
  if (!input) return reply(400,{success:false,error:'Référence documentaire invalide.'});
  const token = req.headers.get('authorization')?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (!token || token.split('.').length !== 3) return reply(401,{success:false,error:'Session requise.'});
  const userClient = await createClient(token);
  const {data: authData,error:authError} = await userClient.auth.getUser(token);
  if (authError || !authData?.user) return reply(401,{success:false,error:'Session requise.'});
  const project = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!project || !serviceKey) return reply(503,{success:false,error:'Service documentaire non configuré.'});
  // This RPC evaluates real account, object and role scope as the calling
  // user and persists the audit before any privileged Storage operation.
  const {data,error} = await userClient.rpc('phase23_request_document_access', {
    p_bucket:input.bucket,p_path:input.path,p_delete:input.action==='delete',
  });
  if (error || data !== true) return reply(403,{success:false,error:'Accès documentaire refusé.'});
  try {
    const restrictedStorage = createStorageClient(project,serviceKey,{auth:{autoRefreshToken:false,persistSession:false}});
    const storage = restrictedStorage.storage.from(input.bucket);
    if (input.action === 'delete') {
      const result = await storage.remove([input.path]);
      if (result.error || !result.data?.length) return reply(409,{success:false,error:'Suppression non confirmée.'});
      return reply(200,{success:true});
    }
    const result = await storage.createSignedUrl(input.path,60);
    if (result.error || !result.data?.signedUrl) return reply(404,{success:false,error:'Document indisponible.'});
    return reply(200,{success:true,url:result.data.signedUrl});
  } catch {
    // Never log URLs, tokens, filenames or raw provider errors.
    return reply(503,{success:false,error:'Service documentaire indisponible.'});
  }
}
