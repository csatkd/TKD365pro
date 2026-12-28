import { createClient as createStorageClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { validateDocumentRequest } from './validation';
import { decideDocumentAccess } from './decision';

const reply = (status: number, body: object) => NextResponse.json(body, {
  status, headers: {'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer'},
});

/** All signed links are issued by this server, never by an untrusted browser. */
export async function POST(req: NextRequest): Promise<Response> {
  const input = validateDocumentRequest(await req.json().catch(() => null));
  if (!input) return reply(400,{success:false,error:'Référence documentaire invalide.'});
  const token = req.headers.get('authorization')?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  if (!token || token.split('.').length !== 3) return reply(401,{success:false,error:'Session requise.'});
  try {
    const userClient = await createClient(token);
    const project = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    // Do not instantiate a privileged client until the caller's audited grant.
    const storageFor = (bucket: typeof input.bucket) => {
      if (!project || !serviceKey) throw new Error('Document service unavailable');
      return createStorageClient(project,serviceKey,{auth:{autoRefreshToken:false,persistSession:false}}).storage.from(bucket);
    };
    const result = await decideDocumentAccess(input, token, {
      verifySession: async token => {
        const {data,error} = await userClient.auth.getUser(token);
        return !error && !!data?.user;
      },
      isConfigured: () => !!project && !!serviceKey,
      // RPC evaluates actual account, role and object scope and persists the
      // access decision using the caller's JWT, never the service role.
      authorize: async input => {
        const {data,error} = await userClient.rpc('phase23_request_document_access', {
          p_bucket:input.bucket,p_path:input.path,p_delete:input.action==='delete',
        });
        return !error && data === true;
      },
      sign: async (input,seconds) => {
        const result = await storageFor(input.bucket).createSignedUrl(input.path,seconds);
        return result.error ? null : result.data?.signedUrl ?? null;
      },
      remove: async input => {
        const result = await storageFor(input.bucket).remove([input.path]);
        return !result.error && !!result.data?.length;
      },
    });
    return reply(result.status,result.body);
  } catch {
    return reply(503,{success:false,error:'Service documentaire indisponible.'});
  }
}
