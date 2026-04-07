import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AnimatePresence } from 'framer-motion';
import AlertCard from './AlertCard';

export default function AnomalyFeed({ feed, onBlockIp }) {
  const [clearedAt, setClearedAt] = useState(0);

  const handleClearAll = () => {
    setClearedAt(Date.now());
  };

  const visibleFeed = feed.filter(alert => new Date(alert.timestamp).getTime() >= clearedAt);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-white text-lg font-semibold">Anomaly Alerts</h2>
          {visibleFeed.length > 0 && (
            <Badge variant="destructive" className="bg-red-500 text-white">
              {visibleFeed.length}
            </Badge>
          )}
        </div>
        <Button 
          variant="ghost" 
          className="text-white/50 hover:text-white hover:bg-white/10"
          onClick={handleClearAll}
          disabled={visibleFeed.length === 0}
        >
          Clear All
        </Button>
      </div>

      <div className="max-h-[420px] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-white/20 scrollbar-track-transparent">
        {visibleFeed.length === 0 ? (
          <div className="h-40 flex flex-col items-center justify-center gap-3">
            <ShieldCheck size={48} className="text-green-400" />
            <span className="text-white/40 text-sm">All clear — no anomalies detected</span>
          </div>
        ) : (
          <AnimatePresence>
            {visibleFeed.map((alert) => (
              <AlertCard 
                key={alert.id || `${alert.ip}-${alert.timestamp}`} 
                alert={alert}
                onBlock={onBlockIp}
              />
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
