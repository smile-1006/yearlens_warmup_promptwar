export { useToasts, ToastViewport } from './ui';
export type { ToastMsg } from './ui';
import { ToastCtx } from './ui';
import { useContext } from 'react';

export function useToast() {
  const v = useContext(ToastCtx);
  if (!v) throw new Error('ToastCtx provider missing');
  return v;
}

export { ToastCtx };
