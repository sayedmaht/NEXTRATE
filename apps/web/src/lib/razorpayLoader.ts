declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on?: (
        event: string,
        handler: (response: { error?: { description?: string; reason?: string } }) => void,
      ) => void;
    };
  }
}

const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
const RAZORPAY_LOAD_TIMEOUT_MS = 12_000;

let pendingLoad: Promise<boolean> | null = null;

/**
 * Dynamically loads Razorpay Checkout SDK on demand without blocking initial page paint.
 */
export function loadRazorpayCheckout(): Promise<boolean> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser window.'));
  }

  if (window.Razorpay) {
    return Promise.resolve(true);
  }

  if (pendingLoad) {
    return pendingLoad;
  }

  pendingLoad = new Promise<boolean>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_URL}"]`,
    );

    const timer = window.setTimeout(() => {
      pendingLoad = null;
      reject(
        new Error(
          'Razorpay Checkout SDK timed out. Check your connection or disable ad/script blockers.',
        ),
      );
    }, RAZORPAY_LOAD_TIMEOUT_MS);

    const handleSuccess = () => {
      window.clearTimeout(timer);
      if (window.Razorpay) {
        resolve(true);
      } else {
        pendingLoad = null;
        reject(
          new Error(
            'Razorpay script loaded, but window.Razorpay was not initialized.',
          ),
        );
      }
    };

    const handleFailure = () => {
      window.clearTimeout(timer);
      pendingLoad = null;
      if (existing && !existing.dataset.loaded) {
        existing.remove();
      }
      reject(
        new Error(
          'Unable to load Razorpay Checkout SDK. Please disable script blockers or check CSP/network.',
        ),
      );
    };

    if (existing) {
      existing.addEventListener('load', handleSuccess, { once: true });
      existing.addEventListener('error', handleFailure, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = 'true';
      handleSuccess();
    };
    script.onerror = handleFailure;
    document.head.appendChild(script);
  });

  return pendingLoad;
}
