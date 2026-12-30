// Test-only resolver for the exact, dependency-free application branding alias.
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,nextResolve){
 return specifier==='@/lib/footerBranding'
  ? nextResolve(new URL('../../artifacts/tkd365pro/src/lib/footerBranding.ts',import.meta.url).href,context)
  : nextResolve(specifier,context);
}});
