import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/** Whether this browser can use passkeys. False on the server and while hydrating. */
export function usePasskeySupport() {
  return useSyncExternalStore(
    subscribe,
    () => !!window.PublicKeyCredential,
    () => false
  );
}
