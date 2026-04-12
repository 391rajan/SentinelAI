import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, LogOut } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../hooks/useAuth';

export default function Header({ isConnected, modelStatus }) {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [time, setTime] = useState(new Date().toLocaleTimeString());
  const [retrained, setRetrained] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (modelStatus?.retrainCycles > 0) {
      setRetrained(true);
      const t = setTimeout(() => setRetrained(false), 1600);
      return () => clearTimeout(t);
    }
  }, [modelStatus?.retrainCycles]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const cycles = modelStatus?.retrainCycles ?? 0;

  return (
    <header className="w-full bg-black/40 backdrop-blur-md border-b border-white/10 py-3 px-6 flex items-center justify-between">
      {/* ── Left — Logo + Model version pill ─────────────────────────── */}
      <div className="flex items-center gap-3">
        <ShieldAlert className="text-blue-500 w-8 h-8" />
        <div className="flex flex-col">
          <span className="text-white text-[18px] font-semibold leading-tight">SentinelAI</span>
          <span className="text-blue-400 text-[10px] tracking-widest font-medium">ANOMALY DETECTION</span>
        </div>

        {/* Model version pill */}
        <AnimatePresence>
          {cycles > 0 && (
            <motion.span
              key={cycles}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{
                opacity: 1,
                scale: 1,
                backgroundColor: retrained
                  ? ['rgba(245,158,11,0.25)', 'rgba(255,255,255,0.05)']
                  : 'rgba(255,255,255,0.05)',
              }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: retrained ? 1.5 : 0.3 }}
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full border border-white/10 text-amber-300"
              style={{ backdropFilter: 'blur(4px)' }}
            >
              Model v{cycles}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      {/* ── Right — User info + time + connection badge ─────────────── */}
      <div className="flex items-center gap-4">
        {/* User section */}
        {user && (
          <div className="flex items-center gap-2">
            <span className="text-white/70 text-sm font-medium">{user.username}</span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                isAdmin
                  ? 'text-blue-400 border-blue-500/30 bg-blue-500/10'
                  : 'text-white/40 border-white/10 bg-white/5'
              }`}
            >
              {user.role}
            </span>
          </div>
        )}

        {/* Logout button */}
        <button
          id="logout-btn"
          onClick={handleLogout}
          title="Sign out"
          className="p-1.5 rounded-lg text-white/30 hover:text-white/70 hover:bg-white/5 transition-colors"
        >
          <LogOut className="w-4 h-4" />
        </button>

        {/* Clock */}
        <span className="text-white/70 font-mono text-sm">{time}</span>

        {/* Connection badge */}
        {isConnected ? (
          <Badge variant="outline" className="border-green-500/30 bg-green-500/10 text-green-400 gap-2 pr-3 py-1">
            <motion.div
              className="w-2 h-2 rounded-full bg-green-500"
              animate={{ scale: [1, 1.3, 1] }}
              transition={{ repeat: Infinity, duration: 1.5 }}
            />
            Live
          </Badge>
        ) : (
          <Badge variant="outline" className="border-red-500/30 bg-red-500/10 text-red-400 gap-2 pr-3 py-1">
            <div className="w-2 h-2 rounded-full bg-red-500" />
            Disconnected
          </Badge>
        )}
      </div>
    </header>
  );
}
