/**
 * Login page - ReachInbox Studio
 */
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Mail } from 'lucide-react';

export function Login() {
  const { user, login, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const error = searchParams.get('error');

  useEffect(() => {
    if (user && !loading) {
      navigate('/scheduled', { replace: true });
    }
  }, [user, loading, navigate]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-app-bg">
        <div className="text-text-muted">Loading...</div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-app-bg">
      <div className="w-full max-w-md p-8 bg-surface rounded-card border border-border">
        {/* Logo */}
        <div className="flex items-center justify-center mb-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-emerald rounded-lg flex items-center justify-center">
              <Mail className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-semibold text-midnight">ReachInbox Studio</span>
          </div>
        </div>

        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-2xl font-semibold text-midnight mb-2">Welcome back</h1>
          <p className="text-sm text-text-secondary">Sign in to manage your scheduled emails</p>
        </div>

        {/* Google Sign In */}
        <button
          onClick={login}
          className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-surface border border-border text-midnight rounded-lg hover:bg-app-bg transition-colors mb-6 font-medium"
        >
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path
              d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"
              fill="#4285F4"
            />
            <path
              d="M9.003 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.96v2.332C2.44 15.983 5.485 18 9.003 18z"
              fill="#34A853"
            />
            <path
              d="M3.964 10.712c-.18-.54-.282-1.117-.282-1.71 0-.593.102-1.17.282-1.71V4.96H.957C.347 6.175 0 7.55 0 9.002c0 1.452.348 2.827.957 4.042l3.007-2.332z"
              fill="#FBBC05"
            />
            <path
              d="M9.003 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.464.891 11.426 0 9.003 0 5.485 0 2.44 2.017.96 4.958L3.967 7.29c.708-2.127 2.692-3.71 5.036-3.71z"
              fill="#EA4335"
            />
          </svg>
          Continue with Google
        </button>

        {error && (
          <div className="p-3 bg-error-bg border border-error-text rounded-lg text-sm text-error-text text-center mb-6">
            Authentication failed. Please try again.
          </div>
        )}

        {/* Divider */}
        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-border"></div>
          </div>
          <div className="relative flex justify-center text-xs">
            <span className="px-3 bg-surface text-text-muted">Or sign in with email</span>
          </div>
        </div>

        {/* Email/Password (Disabled) */}
        <div className="space-y-3">
          <input
            type="email"
            placeholder="Email address"
            disabled
            className="w-full px-3 py-2 bg-app-bg border border-border rounded-lg text-base text-midnight placeholder:text-text-muted opacity-50 cursor-not-allowed"
          />
          <input
            type="password"
            placeholder="Password"
            disabled
            className="w-full px-3 py-2 bg-app-bg border border-border rounded-lg text-base text-midnight placeholder:text-text-muted opacity-50 cursor-not-allowed"
          />
          <button
            disabled
            className="w-full px-4 py-2.5 bg-emerald text-white rounded-lg font-medium opacity-50 cursor-not-allowed"
          >
            Sign in
          </button>
        </div>

        {/* Footer */}
        <p className="mt-6 text-xs text-text-muted text-center">
           Secure authentication powered by Google OAuth
        </p>
      </div>
    </div>
  );
}
