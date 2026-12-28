import type { RequestDocument } from './validation';
import type { CheckedDocument } from './inspection';
import { DocumentBusyError } from './admission';

type DocumentAccessDependencies = {
  verifySession: (token: string) => Promise<boolean>;
  isConfigured: () => boolean;
  authorize: (input: RequestDocument) => Promise<boolean>;
  inspect: (input: RequestDocument) => Promise<CheckedDocument | null>;
  remove: (input: RequestDocument) => Promise<boolean>;
};
type Decision = {status:number;body:{success:boolean;error?:string}; document?:{bytes:Buffer;mime:string}};
const fail=(status:number,error:string):Decision=>({status,body:{success:false,error}});

/** Only the original inspected bytes are returned, never another Storage URL. */
export async function decideDocumentAccess(input: RequestDocument, token: string, deps: DocumentAccessDependencies): Promise<Decision> {
  try {
    if (!await deps.verifySession(token)) return fail(401,'Session requise.');
    if (!deps.isConfigured()) return fail(503,'Service documentaire non configuré.');
    if (!await deps.authorize(input)) return fail(403,'Accès documentaire refusé.');
    if (input.action==='delete') {
      if (!await deps.remove(input)) return fail(409,'Suppression non confirmée.');
      return {status:200,body:{success:true}};
    }
    const checked=await deps.inspect(input);
    if(!checked) return fail(503,'Contrôle documentaire indisponible.');
    if(checked.inspection.status==='quarantined') return fail(422,'Pièce isolée : déposez une nouvelle pièce conforme.');
    if(checked.inspection.status!=='clean'||!checked.bytes||!checked.inspection.mime) return fail(503,'Contrôle documentaire indisponible.');
    // Recheck caller and scope after the potentially long scan, before release.
    if(!await deps.verifySession(token)) return fail(401,'Session requise.');
    if(!await deps.authorize(input)) return fail(403,'Accès documentaire refusé.');
    if(input.action==='inspect') return {status:200,body:{success:true}};
    return {status:200,body:{success:true},document:{bytes:checked.bytes,mime:checked.inspection.mime}};
  } catch (error) {
    if(error instanceof DocumentBusyError)return fail(429,'Service documentaire occupé. Réessayez dans quelques instants.');
    return fail(503,'Service documentaire indisponible.');
  }
}
