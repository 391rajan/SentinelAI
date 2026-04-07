import { useState } from 'react';
import { motion } from 'framer-motion';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';

export default function AlertCard({ alert, onBlock }) {
  const [blocked, setBlocked] = useState(false);
  const [loading, setLoading] = useState(false);

  const error = alert.errorScore || 0;
  const isSevere = error > 0.85;

  const handleBlockIp = async () => {
    setLoading(true);
    try {
      const res = await fetch('http://localhost:3000/block-ip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip: alert.ip })
      });
      if (res.ok) {
        setBlocked(true);
        if (onBlock) onBlock();  // notify parent to increment metric
      }
    } catch (e) {
      console.error(e);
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
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleBlockIp}
            disabled={blocked || loading}
            className={`bg-white/5 border-white/10 ${blocked ? 'text-green-400 border-green-500/30' : 'text-white hover:bg-white/10'}`}
          >
            {blocked ? 'Blocked ✓' : (loading ? 'Blocking...' : 'Block IP')}
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}
