import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import api, {
  GOOGLE_CLIENT_ID,
  fetchAuthConfig,
  getApiErrorMessage,
  googleLogin,
  loadGoogleGsiScript,
} from '../api';
import type { GoogleAccountsWindow, GoogleCredentialResponse } from '../types';
import { useTheme } from '../context/storeContexts';
import { BrandLogo } from '../components/BrandLogo';

export const AuthPage: React.FC<{ onLoginSuccess: () => void }> = ({ onLoginSuccess }) => {
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const [isLogin, setIsLogin] = useState(true);

  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleClientId, setGoogleClientId] = useState(GOOGLE_CLIENT_ID);

  useEffect(() => {
    if (googleClientId) return;
    let active = true;
    fetchAuthConfig().then((cfg) => {
      if (active && cfg.google_client_id) {
        setGoogleClientId(cfg.google_client_id);
      }
    });
    return () => { active = false; };
  }, [googleClientId]);

  const handleGoogleResponse = useCallback(async (response: GoogleCredentialResponse) => {
    setLoading(true);
    try {
      await googleLogin(response.credential);
      onLoginSuccess();
      navigate('/');
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Google sign-in failed.'));
    } finally {
      setLoading(false);
    }
  }, [navigate, onLoginSuccess]);

  useEffect(() => {
    if (!googleClientId) return;

    return loadGoogleGsiScript(() => {
      const gsi = (window as GoogleAccountsWindow).google;
      if (!gsi) return;
      gsi.accounts.id.initialize({
        client_id: googleClientId,
        callback: handleGoogleResponse
      });
      const container = document.getElementById('googleSignInDivPage');
      if (container) {
        container.innerHTML = '';
        gsi.accounts.id.renderButton(
          container,
          {
            theme: isDark ? 'filled_black' : 'outline',
            size: 'large',
            width: 340,
            shape: 'rectangular',
            text: isLogin ? 'signin_with' : 'signup_with',
          }
        );
      }
    });
  }, [isLogin, isDark, googleClientId, handleGoogleResponse]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isLogin) {
      if (password.length < 8) return setError('Password must be at least 8 characters.');
      if (password !== confirmPassword) return setError('Passwords do not match.');
    }

    setLoading(true);
    try {
      if (isLogin) {
        await api.post('/auth/login/', { identifier, password });
      } else {
        await api.post('/auth/signup/', { name, phone, email, password });
      }
      onLoginSuccess();
      navigate('/');
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Sign in failed. Check your credentials and try again.'));
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 bg-stone-ground border border-stone-border rounded-[8px] text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-cobalt focus:bg-surface transition-colors';
  const labelClass = 'block text-xs font-medium text-ink-secondary mb-1.5';

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 font-sans animate-hw-enter">
      <div className="max-w-[420px] w-full bg-surface rounded-[16px] border border-stone-border p-6 sm:p-8">
        <div className="mb-6">
          <div className="mb-4">
            <BrandLogo size="sm" />
          </div>
          <h1 className="text-2xl font-medium text-ink tracking-[-0.02em]">
            {isLogin ? 'Sign in to AuraTech' : 'Create an account'}
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            {isLogin ? 'Use your email, phone number, or username' : 'Manage orders and saved delivery addresses'}
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-5 px-3.5 py-2.5 bg-negative-tint border border-negative/20 text-negative text-xs font-medium rounded-[8px] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isLogin ? (
            <div>
              <label className={labelClass}>Email, phone, or username</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
                className={inputClass}
                placeholder="name@example.com or 017XXXXXXXX"
              />
            </div>
          ) : (
            <>
              <div>
                <label className={labelClass}>Full name</label>
                <input type="text" required value={name} onChange={e => setName(e.target.value)} className={inputClass} placeholder="Full name" />
              </div>
              <div>
                <label className={labelClass}>Phone number</label>
                <input type="tel" required value={phone} onChange={e => setPhone(e.target.value)} className={`${inputClass} font-mono tabular-nums`} placeholder="017XXXXXXXX" />
              </div>
              <div>
                <label className={labelClass}>Email address</label>
                <input type="email" required value={email} onChange={e => setEmail(e.target.value)} className={inputClass} placeholder="name@example.com" />
              </div>
            </>
          )}

          <div>
            <label className={labelClass}>Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                className={`${inputClass} pr-10`}
                placeholder="Enter password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!isLogin && (
            <div>
              <label className={labelClass}>Confirm password</label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className={`${inputClass} pr-10`}
                  placeholder="Re-enter password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-primary hover:bg-primary-hover text-primary-foreground font-medium text-sm rounded-[8px] transition-colors disabled:opacity-60 active:scale-[0.98]"
          >
            {loading ? 'Processing...' : isLogin ? 'Sign in' : 'Create account'}
          </button>
        </form>

        {googleClientId && (
          <>
            <div className="mt-5 flex items-center gap-3">
              <span className="h-px bg-stone-border flex-1" />
              <span className="text-xs text-ink-muted">or continue with Google</span>
              <span className="h-px bg-stone-border flex-1" />
            </div>

            <div id="googleSignInDivPage" className="mt-4 flex justify-center w-full min-h-[44px]" />
          </>
        )}

        <div className="mt-6 text-center text-sm text-ink-secondary">
          {isLogin ? 'New to AuraTech? ' : 'Already have an account? '}
          <button
            onClick={() => { setIsLogin(!isLogin); setError(''); }}
            className="text-cobalt hover:text-cobalt-hover font-medium underline"
          >
            {isLogin ? 'Create an account' : 'Sign in'}
          </button>
        </div>
      </div>
    </div>
  );
};
