import React, { useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  createAccountWithEmailPassword,
  signInWithEmailPassword,
  signInWithGoogle,
} from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import gothicCrestImg from '../assets/images/gothic_cathedral_crest_1795952100648.jpg';

interface SignInWindowProps {
  isModal?: boolean;
  onClose?: () => void;
  onSignedIn?: () => void;
}

const FIREBASE_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

export const SignInWindow: React.FC<SignInWindowProps> = ({
  isModal = false,
  onClose,
  onSignedIn,
}) => {
  const [authTab, setAuthTab] = useState<'signin' | 'create'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [needsProviderEnable, setNeedsProviderEnable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [crestFailed, setCrestFailed] = useState(false);

  const mapAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    setNeedsProviderEnable(false);

    if (msg.includes('popup-closed-by-user')) {
      return 'Sign-in window was closed before completing Google authentication.';
    }
    if (msg.includes('popup-blocked')) {
      return 'Please allow pop-ups in your browser to open the Google sign-in window.';
    }
    if (msg.includes('auth/operation-not-allowed')) {
      setNeedsProviderEnable(true);
      return 'Email/Password sign-in is currently turned off in your Firebase project. Enable Email/Password in Firebase Console > Authentication > Sign-in method, then click again.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists. Switch to Sign In instead.';
    }
    if (
      msg.includes('auth/invalid-credential') ||
      msg.includes('auth/wrong-password') ||
      msg.includes('auth/user-not-found')
    ) {
      return 'Incorrect email or password, or account not found. Please check your details or switch to Create Account.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters long.';
    }
    if (msg.includes('auth/invalid-email')) {
      return 'Please enter a valid email address.';
    }
    if (msg.includes('auth/too-many-requests')) {
      return 'Too many attempts detected. Please wait a moment before trying again.';
    }
    return msg || 'Authentication failed. Please try again.';
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNeedsProviderEnable(false);
    setLoadingGoogle(true);
    try {
      await signInWithGoogle();
      onSignedIn?.();
      onClose?.();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }
    if (authTab === 'create' && password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    setError(null);
    setNeedsProviderEnable(false);
    setLoadingEmail(true);
    try {
      if (authTab === 'create') {
        await createAccountWithEmailPassword(email, password, displayName);
      } else {
        await signInWithEmailPassword(email, password);
      }
      onSignedIn?.();
      onClose?.();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoadingEmail(false);
    }
  };

  const busy = loadingGoogle || loadingEmail;

  const windowCard = (
    <div
      role={isModal ? 'dialog' : undefined}
      aria-modal={isModal ? 'true' : undefined}
      aria-labelledby="signin-window-title"
      className="w-full max-w-[440px] gothic-card-3d rounded-xl overflow-hidden"
    >
      {/* Window Chrome Header */}
      <div className="px-5 py-3 border-b border-[#2b2235] flex items-center justify-between bg-[#100d15]">
        <div className="flex items-center gap-2 text-xs font-medium text-[#cfc5da]">
          <Lock className="w-3.5 h-3.5 text-[#c9a25e]" />
          <span className="font-display tracking-wider">HEY LABS Vault Access</span>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in window"
            className="w-7 h-7 inline-flex items-center justify-center rounded-md text-[#9b91a8] hover:text-[#f3ede2] hover:bg-[#221b2b] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-6">
        {/* Gothic Cathedral Crest Header */}
        <div className="flex items-center gap-3.5">
          {crestFailed ? (
            <div className="w-12 h-12 rounded-lg border border-[#4a3759] bg-[#181220] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-[#e5c37a]" />
            </div>
          ) : (
            <img
              src={gothicCrestImg}
              alt="HEY LABS gothic crest"
              referrerPolicy="no-referrer"
              onError={() => setCrestFailed(true)}
              className="w-12 h-12 rounded-lg object-cover border border-[#4a3759] shadow-[0_6px_18px_rgba(0,0,0,0.6)] shrink-0"
            />
          )}
          <div>
            <h2
              id="signin-window-title"
              className="font-display text-xl font-bold tracking-wide text-[#f3ede2]"
            >
              {authTab === 'signin' ? 'Enter HEY LABS' : 'Forge Your Account'}
            </h2>
            <p className="text-xs text-[#9b91a8] mt-0.5">
              {authTab === 'signin'
                ? 'Sign in to unlock Speech Studio, Voices & History'
                : 'Create an encrypted Firebase account to begin'}
            </p>
          </div>
        </div>

        {/* Google Sign-In */}
        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleSignIn}
          className="mt-5 w-full py-2.5 px-4 bg-[#191522] hover:bg-[#221c2d] border border-[#3a2f47] hover:border-[#c9a25e]/70 disabled:opacity-50 text-[#f3ede2] text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a]"
        >
          {loadingGoogle ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#e5c37a]" />
              <span>Connecting Google...</span>
            </>
          ) : (
            <>
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </>
          )}
        </button>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3">
          <div className="flex-1 h-px bg-[#2b2235]" />
          <span className="text-[11px] font-medium text-[#8a7f99]">
            or continue with email
          </span>
          <div className="flex-1 h-px bg-[#2b2235]" />
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-1 p-1 gothic-inset rounded-lg mb-4">
          <button
            type="button"
            onClick={() => {
              setAuthTab('signin');
              setError(null);
              setNeedsProviderEnable(false);
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              authTab === 'signin'
                ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                : 'text-[#9b91a8] hover:text-[#ede6d8]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthTab('create');
              setError(null);
              setNeedsProviderEnable(false);
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              authTab === 'create'
                ? 'bg-[#211a2b] text-[#f3ede2] border border-[#3e314d]'
                : 'text-[#9b91a8] hover:text-[#ede6d8]'
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Email / Password Form */}
        <form onSubmit={handleEmailSubmit} className="space-y-3">
          {authTab === 'create' && (
            <div>
              <label
                htmlFor="auth-display-name"
                className="block text-xs font-medium text-[#cfc5da] mb-1"
              >
                Full Name
              </label>
              <input
                id="auth-display-name"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Alex Morgan"
                className="w-full px-3 py-2 text-sm text-[#f3ede2] placeholder:text-[#665c73] gothic-inset rounded-lg focus:outline-none focus:border-[#c9a25e] transition-colors"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-[#cfc5da] mb-1"
            >
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 text-sm text-[#f3ede2] placeholder:text-[#665c73] gothic-inset rounded-lg focus:outline-none focus:border-[#c9a25e] transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-[#cfc5da] mb-1"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={
                  authTab === 'create' ? 'new-password' : 'current-password'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  authTab === 'create' ? 'At least 6 characters' : 'Enter password'
                }
                className="w-full pl-3 pr-9 py-2 text-sm text-[#f3ede2] placeholder:text-[#665c73] gothic-inset rounded-lg focus:outline-none focus:border-[#c9a25e] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8a7f99] hover:text-[#f3ede2]"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 bg-[#2a1216] border border-[#7f1d1d] rounded-lg space-y-2 text-xs text-[#fecaca]"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#f87171]" />
                <span>{error}</span>
              </div>
              {needsProviderEnable && (
                <div className="pt-2 border-t border-[#7f1d1d]/60 space-y-1.5 text-[11px] text-[#fca5a5]">
                  <p>
                    Project <code className="font-mono text-white">{firebaseConfig.projectId}</code>:
                    Click <strong className="text-white">Email/Password → Enable → Save</strong> inside Firebase Console.
                  </p>
                  <a
                    href={FIREBASE_PROVIDERS_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#450a0a] hover:bg-[#5c1010] border border-[#991b1b] text-white rounded-md font-medium transition-colors"
                  >
                    <span>Open Firebase Sign-in Method Settings</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="gothic-crimson-btn w-full py-2.5 px-4 disabled:opacity-50 text-sm font-medium rounded-lg flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e5c37a]"
          >
            {loadingEmail ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {authTab === 'create' ? 'Creating Account...' : 'Signing In...'}
                </span>
              </>
            ) : (
              <span>
                {authTab === 'create' ? 'Create Account with Password' : 'Sign In'}
              </span>
            )}
          </button>
        </form>

        {/* Transparent Security & Privacy Notice */}
        <div className="mt-4 pt-3.5 border-t border-[#261f30] flex items-start gap-2 text-[11px] text-[#8f859c] leading-relaxed">
          <ShieldCheck className="w-3.5 h-3.5 text-[#c9a25e] shrink-0 mt-0.5" />
          <span>
            Passwords are encrypted by Firebase Authentication. After signing in, you can choose to Allow or Deny optional location permission for network verification.
          </span>
        </div>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
        {windowCard}
      </div>
    );
  }

  return windowCard;
};
