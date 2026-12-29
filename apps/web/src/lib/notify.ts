type ToastAction = {
  label: string;
  onClick: () => void;
};

type ToastOptions = {
  duration?: number;
  action?: ToastAction;
};

async function loadToast() {
  const mod = await import('sonner');
  return mod.toast;
}

export function notify(message: string, options?: ToastOptions): void {
  void loadToast().then((t) => t(message, options));
}

notify.success = (message: string, options?: ToastOptions): void => {
  void loadToast().then((t) => t.success(message, options));
};

notify.error = (message: string, options?: ToastOptions): void => {
  void loadToast().then((t) => t.error(message, options));
};

notify.warning = (message: string, options?: ToastOptions): void => {
  void loadToast().then((t) => t.warning(message, options));
};

notify.info = (message: string, options?: ToastOptions): void => {
  void loadToast().then((t) => t.info(message, options));
};
