import { createContext, useContext } from "react";

export type ToastNotice = {
  message: string;
  detail?: string;
  group?: string;
  action?: { label: string; run: () => void };
};
export const ToastContext = createContext<(notice: ToastNotice) => void>(() => undefined);
export function useToast() {
  return useContext(ToastContext);
}
