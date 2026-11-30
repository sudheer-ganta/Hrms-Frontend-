/**
 * Two-step confirmation bridge between the API layer and the on-screen prompt.
 * The API layer calls `askForOtp(attempt)` when the server answers 428 OTP_REQUIRED; the <OtpPrompt/> component
 * (mounted once in the app) subscribes with `onOtpRequest`, shows the box, and calls `attempt(code)` until it works.
 */
export interface OtpRequest {
  /** Retries the original change with the typed code. Rejects with the API error when the code is wrong. */
  attempt: (code: string) => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
}

type Listener = (req: OtpRequest) => void;
let listener: Listener | null = null;

export const onOtpRequest = (fn: Listener): (() => void) => {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
};

export const askForOtp = (attempt: (code: string) => Promise<unknown>): Promise<unknown> =>
  new Promise((resolve, reject) => {
    if (!listener) { reject(new Error('Confirmation is needed but the confirmation box is not available. Reload the page.')); return; }
    listener({ attempt, resolve, reject });
  });
