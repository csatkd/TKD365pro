import { registerHooks } from 'node:module';

// Node 24 strips TypeScript types natively. Match the existing project's
// extensionless relative TS imports only; preserve normal resolution first.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (error?.code !== 'ERR_MODULE_NOT_FOUND'
          || !specifier.startsWith('.')
          || /\.[cm]?[jt]sx?$/.test(specifier)) throw error;
      return nextResolve(specifier + '.ts', context);
    }
  },
});
