/**
 * Every privileged host-administration operation the Admin Mode helper may run,
 * gathered from the per-area modules. None of these modules import panel code.
 */
import { SETTINGS_OPS } from './hostSettingsOps.js';
import { TLS_OPS } from './hostTlsOps.js';

export const HOST_ADMIN_OPS = {
  ...SETTINGS_OPS,
  ...TLS_OPS,
};

export type HostAdminOp = keyof typeof HOST_ADMIN_OPS;
type FirstArg<F> = F extends (a: infer A, ...rest: never[]) => unknown ? (unknown extends A ? Record<string, never> : A) : Record<string, never>;
/** Operations without arguments take `{}`. */
export type HostAdminArgs<K extends HostAdminOp> = (typeof HOST_ADMIN_OPS)[K] extends () => unknown ? Record<string, never> : FirstArg<(typeof HOST_ADMIN_OPS)[K]>;
export type HostAdminResult<K extends HostAdminOp> = Awaited<ReturnType<(typeof HOST_ADMIN_OPS)[K]>>;
