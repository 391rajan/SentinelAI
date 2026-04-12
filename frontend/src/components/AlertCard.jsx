import { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { useAuth } from '../hooks/useAuth';
import api from '../lib/api';

export default function AlertCard({ alert, onBlock }) {
  const { isAdmin } = useAuth();
  const [blocked, setBlocked] = useState(false);
  const [loading, setLoading] = useState(false);

  const error    = alert.errorScore || 0;
  const isSevere = error > 0.85;

  const handleBlockIp = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const res = await api.post('/block-ip', { ip: alert.ip });
      if (res.status === 200 || res.status === 201) {
        setBlocked(true);
        if (onBlock) onBlock();
      }
    } catch (e) {
      console.error('Block IP failed:', e?.response?.data || e.message);
    } finally {
      setLoading(false);
    }
  };

  const formattedTime = new Date(alert.timestamp).toLocaleTimeString([], { hour12: false });

  return (
    <motion.div
      initial={{ opacity: 0, x: -20, height: 0 }}
      animate={{ opacity: 1, x: 0, height: 'auto' }}
      exit={{ opacity: 0, x: 20, height: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
    >
      <motion.div
        whileHover={{ scale: 1.02 }}
        className={`bg-white/5 backdrop-blur border border-white/10 rounded-2xl mb-3 flex items-center p-4 border-l-4 ${
          isSevere ? 'border-l-red-500' : 'border-l-amber-400'
        }`}
      >
        <div className="flex-1">
          <div className="text-white font-mono text-sm">{alert.ip}</div>
          <div className="text-white/50 text-xs">{alert.endpoint}</div>
        </div>

        <div className="flex-1 px-4 text-center">
          <div className={`text-xl font-bold mb-1 ${isSevere ? 'text-red-500' : 'text-amber-400'}`}>
            {error.toFixed(4)}
          </div>
          <Progress
            value={error * 100}
            className="h-1.5"
            indicatorClass={isSevere ? 'bg-red-500' : 'bg-amber-400'}
          />
        </div>

        <div className="flex-1 flex flex-col items-end gap-2">
          <div className="text-white/40 text-xs">{formattedTime}</div>

          {/* Block IP — greyed out for VIEWERs; never hidden */}
          <div title={!isAdmin ? 'Admin access required.' : ''}>
            <Button
              variant="outline"
              size="sm"
              onClick={handleBlockIp}
              disabled={blocked || loading || !isAdmin}
              className={`bg-white/5 border-white/10 ${
                blocked
                  ? 'text-green-400 border-green-500/30'
                  : !isAdmin
                  ? 'text-white/25 border-white/5 cursor-not-allowed'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              {blocked ? (
                'Blocked ✓'
              ) : !isAdmin ? (
                <span className="flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Block IP
                </span>
              ) : loading ? (
                'Blocking…'
              ) : (
                'Block IP'
              )}
            </Button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
