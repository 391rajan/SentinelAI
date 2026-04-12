import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldAlert, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate  = useNavigate();

  const [username,  setUsername]  = useState('');
  const [password,  setPassword]  = useState('');
  const [showPass,  setShowPass]  = useState(false);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState('');
  const [shakeKey,  setShakeKey]  = useState(0);  // increment to re-trigger shake

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err) {
      const msg = err?.response?.data?.error || 'Login failed. Please try again.';
      setError(msg);
      setShakeKey((k) => k + 1);   // re-trigger shake animation
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-[#0A0A0F] flex items-center justify-center relative"
      style={{
        backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(255,255,255,0.12) 1px, transparent 0)',
        backgroundSize: '24px 24px',
      }}
    >
      {/* Animated card — shakes on error */}
      <AnimatePresence mode="wait">
        <motion.div
          key={shakeKey}
          initial={{ opacity: 0, y: 24 }}
          animate={
            shakeKey > 0
              ? { opacity: 1, y: 0, x: [-12, 12, -10, 10, -6, 6, 0] }
              : { opacity: 1, y: 0 }
          }
          transition={
            shakeKey > 0
              ? { duration: 0.45, ease: 'easeOut' }
              : { duration: 0.35 }
          }
          className="w-[400px] bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-8 shadow-2xl"
        >
          {/* ── Logo ── */}
          <div className="flex flex-col items-center mb-8">
            <div className="p-3 rounded-full bg-blue-500/10 border border-blue-500/20 mb-4">
              <ShieldAlert className="w-8 h-8 text-blue-500" />
            </div>
            <h1 className="text-white text-2xl font-bold tracking-tight">SentinelAI</h1>
            <p className="text-white/50 text-sm mt-1">Sign in to your account</p>
          </div>

          {/* ── Form ── */}
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {/* Username */}
            <div className="flex flex-col gap-1.5">
              <label className="text-white/60 text-xs uppercase tracking-wider">
                Username
              </label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                disabled={loading}
                className="bg-white/5 border border-white/10 rounded-lg px-4 py-2.5 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/30 transition-colors disabled:opacity-50"
                placeholder="Enter username"
              />
            </div>

            {/* Password */}
            <div className="flex flex-col gap-1.5">
              <label className="text-white/60 text-xs uppercase tracking-wider">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={loading}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-2.5 pr-11 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/30 transition-colors disabled:opacity-50"
                  placeholder="Enter password"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition-colors"
                  tabIndex={-1}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Error message */}
            <AnimatePresence>
              {error && (
                <motion.p
                  key="error"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="text-red-400 text-sm text-center"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            {/* Submit */}
            <button
              id="login-btn"
              type="submit"
              disabled={loading}
              className="mt-1 w-full bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/40 disabled:cursor-not-allowed text-white font-semibold rounded-lg py-2.5 text-sm transition-colors flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Signing in…
                </>
              ) : (
                'Sign In'
              )}
            </button>
          </form>

          {/* ── Demo credentials ── */}
          <div className="mt-6 bg-white/5 rounded-lg p-3 space-y-1.5">
            <p className="text-white/30 text-xs uppercase tracking-wider mb-2">Demo credentials</p>
            <div className="font-mono text-xs space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-blue-400 font-semibold w-14">Admin</span>
                <span className="text-white/60">admin</span>
                <span className="text-white/30">/</span>
                <span className="text-white/60">sentinel_admin_2024</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-white/40 font-semibold w-14">Viewer</span>
                <span className="text-white/60">viewer</span>
                <span className="text-white/30">/</span>
                <span className="text-white/60">sentinel_viewer_2024</span>
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
