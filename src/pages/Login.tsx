import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { 
  Lock, 
  Mail, 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  ArrowRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/apiError';
import { API_BASE } from '../services/api';
import type { LoginCodeChallenge } from '../types/auth.types';

export const Login: React.FC = () => {
  const [identifier, setIdentifier] = useState('');
  // A sleeping server takes a while to start. Waking it now, while the person types their password, hides most of that wait.
  useEffect(() => { fetch(`${API_BASE}/health`, { cache: 'no-store' }).catch(() => undefined); }, []);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Second step (only when the server asks for it): the code emailed after the password.
  const [challenge, setChallenge] = useState<LoginCodeChallenge | null>(null);
  const [code, setCode] = useState('');
  const [resendMsg, setResendMsg] = useState<string | null>(null);

  const { login, verifyLoginCode, resendLoginCode } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Route by the role the server just returned (the session was stored by login() or verifyLoginCode()).
  const goHome = () => {
    let role: string | undefined;
    try { role = JSON.parse(localStorage.getItem('etimehr_auth_user') || 'null')?.role; } catch { role = undefined; }
    navigate(role === 'EMPLOYEE' ? '/my-dashboard' : '/', { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier || !password) {
      setError('Please enter your email or employee ID and password.');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const next = await login(identifier, password);
      if (next) { setChallenge(next); setCode(''); setResendMsg(null); return; }
      goHome();
    } catch (err: any) {
      setError(errorMessage(err, 'Invalid email/employee ID or password.'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    if (!/^\d{6}$/.test(code.trim())) { setError('Enter the 6-digit code from your email.'); return; }
    try {
      setLoading(true);
      setError(null);
      await verifyLoginCode(challenge.challengeId, code.trim());
      goHome();
    } catch (err: any) {
      setError(errorMessage(err, 'That code is wrong or has expired.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!challenge) return;
    try {
      setError(null);
      setResendMsg(null);
      const next = await resendLoginCode(challenge.challengeId);
      setChallenge({ ...challenge, ...next });
      setResendMsg(`A new code was sent to ${next.sentTo}.`);
    } catch (err: any) {
      setError(errorMessage(err, 'Could not send a new code.'));
    }
  };

  const backToPassword = () => { setChallenge(null); setCode(''); setError(null); setResendMsg(null); setPassword(''); };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-[#011638] to-slate-900 flex items-center justify-center p-4 sm:p-6 text-slate-800 selection:bg-[#1184b0] selection:text-white relative overflow-hidden font-sans">
      {/* Subtle brand ambient glow */}
      <div className="absolute top-1/3 left-1/3 w-96 h-96 bg-[#1184b0]/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/3 right-1/3 w-80 h-80 bg-sky-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Main Card */}
        <div className="bg-white/95 backdrop-blur-xl border border-white/20 shadow-2xl shadow-black/40 rounded-3xl p-8 sm:p-10">
          {/* Logo & Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#011638] to-[#1184b0] text-white font-extrabold text-2xl shadow-lg shadow-[#1184b0]/25 mb-4 ring-4 ring-[#1184b0]/10">
              CM
            </div>
            <h1 className="text-3xl font-extrabold font-heading tracking-tight text-slate-900 flex items-center justify-center gap-2.5">
              ColorMyles <span className="text-xs bg-[#1184b0]/15 text-[#1184b0] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">HRMS</span>
            </h1>
            <p className="text-sm text-slate-500 mt-2 font-medium">Attendance, payroll and self-service in one place</p>
            <p className="text-base font-heading font-bold text-slate-800 mt-6">Sign in to your account</p>
          </div>

          {/* Error Alert */}
          {error && (
            <div className="mb-6 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-rose-700 text-sm font-semibold flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Step 2: the emailed code */}
          {challenge && (
            <form onSubmit={handleVerify} className="space-y-4">
              <div className="text-center">
                <p className="text-lg font-heading font-bold text-slate-900">Check your email</p>
                <p className="text-sm text-slate-500 mt-1.5">We sent a 6-digit code to <span className="font-semibold text-slate-700">{challenge.sentTo}</span>. It expires in {Math.round(challenge.expiresInSeconds / 60)} minutes.</p>
              </div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                autoFocus
                className="w-full text-center tracking-[0.5em] text-2xl font-bold py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-300 focus:outline-none focus:ring-2 focus:ring-[#1184b0] focus:bg-white transition-all"
              />
              {resendMsg && <p className="text-sm text-emerald-700 text-center font-medium">{resendMsg}</p>}
              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#1184b0] to-[#011638] hover:opacity-95 text-white font-semibold text-base transition-all shadow-lg shadow-[#1184b0]/25 flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50"
              >
                {loading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <><span>Verify and sign in</span><ArrowRight className="w-4 h-4" /></>}
              </button>
              <div className="flex items-center justify-between text-sm">
                <button type="button" onClick={backToPassword} className="text-slate-500 hover:text-slate-700 font-semibold">Back</button>
                <button type="button" onClick={handleResend} className="text-[#1184b0] hover:text-[#0d6c92] font-semibold">Send a new code</button>
              </div>
            </form>
          )}

          {/* Form */}
          {!challenge && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">
                Email or Employee ID
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter email or Employee ID" autoComplete="username"
                  className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-base font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1184b0] focus:bg-white transition-all"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••" autoComplete="current-password"
                  className="w-full pl-11 pr-11 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-base font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1184b0] focus:bg-white transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#1184b0] to-[#011638] hover:opacity-95 text-white font-semibold text-base transition-all shadow-lg shadow-[#1184b0]/25 flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-50"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
          )}

          {/* Footer Information */}
          <div className="mt-8 pt-6 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span className="font-medium">Secure session</span>
            </div>
            <span>ColorMyles HRMS</span>
          </div>
        </div>
      </div>
    </div>
  );
};
