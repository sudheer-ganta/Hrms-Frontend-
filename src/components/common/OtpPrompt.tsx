import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { onOtpRequest, OtpRequest } from '../../lib/otpPrompt';
import { normalizeError, errorMessage } from '../../lib/apiError';

/** Asks for the 6-digit code emailed to the signed-in user, then lets the original change go through. */
export const OtpPrompt: React.FC = () => {
  const [req, setReq] = useState<OtpRequest | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const sendCode = async () => {
    setError(null);
    try {
      const r = await api.sendOtp();
      setInfo(`A 6-digit code was emailed to ${r.sentTo}. It works once and expires in ${Math.round(r.expiresInSeconds / 60)} minutes.`);
    } catch (e) {
      setInfo(null);
      setError(errorMessage(e));
    }
  };

  useEffect(() => onOtpRequest((r) => { setReq(r); setCode(''); setError(null); setInfo(null); void sendCode(); }), []);
  useEffect(() => { if (req) inputRef.current?.focus(); }, [req]);

  if (!req) return null;

  const cancel = () => {
    req.reject(new Error('Change cancelled: no confirmation code was entered.'));
    setReq(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code) || busy) return;
    setBusy(true);
    setError(null);
    try {
      req.resolve(await req.attempt(code));
      setReq(null);
    } catch (err) {
      const n = normalizeError(err);
      if (n.code === 'OTP_INVALID') { setError(n.message); setCode(''); inputRef.current?.focus(); }
      else { req.reject(err); setReq(null); } // a different failure (validation, permission...) belongs to the original screen
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-labelledby="otp-title">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center gap-2 text-slate-900">
          <ShieldCheck className="h-5 w-5 text-[#1184b0]" />
          <h2 id="otp-title" className="text-base font-bold">Confirm this change</h2>
        </div>
        <p className="mt-2 text-xs text-slate-500">For safety, every change needs a code we email to you.</p>
        {info && <p className="mt-3 rounded-lg bg-sky-50 p-2 text-xs text-sky-800">{info}</p>}
        <input
          ref={inputRef}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="6-digit code"
          aria-label="Confirmation code"
          className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-lg tracking-[0.4em] focus:border-[#1184b0] focus:outline-none"
        />
        {error && <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">{error}</p>}
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" onClick={() => void sendCode()} className="text-xs font-semibold text-[#1184b0] hover:underline">Send a new code</button>
          <div className="flex gap-2">
            <button type="button" onClick={cancel} className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={code.length !== 6 || busy} className="flex items-center gap-1.5 rounded-xl bg-[#011638] px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40">
              {busy && <Loader2 className="h-3 w-3 animate-spin" />} Confirm
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
