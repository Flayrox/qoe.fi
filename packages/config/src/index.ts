// =====================================================================
// 📦 @qoe/config — Re-exports
// =====================================================================
// Point d'entrée unique pour importer depuis les apps :
//   import { env, ROLES, features, parseTenantHost } from '@qoe/config';
// =====================================================================

export * from './constants';
export * from './features';
export * from './routes';
export * from './agenda';
export * from './surfaces';
export * from './identity';
export * from './schemas';
export * from './tenant';
export * from './legal';
export * from './content-limits';
export * from './roles';
export { PENSEE_CHAR_LIMIT } from '@qoe/schemas';
export * from './domain-hub';
export { getLandingAppUrl, getMainAppUrl } from './domain-hub';
export { env, parseEnv } from './env';
