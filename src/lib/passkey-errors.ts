/**
 * The library's codes for a prompt the member closed, ignored or that another
 * prompt replaced. Every other failure is worth telling.
 */
const CANCELLED = ['ERROR_CEREMONY_ABORTED', 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY'];

export const isPasskeyCancel = (code: string) => CANCELLED.includes(code);
