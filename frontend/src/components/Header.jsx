import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { motion } from 'framer-motion';

export default function Header({ isConnected }) {
  const [time, setTime] = useState(new Date().toLocaleTimeString());

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <header className="w-full bg-black/40 backdrop-blur-md border-b border-white/10 py-3 px-6 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <ShieldAlert className="text-blue-500 w-8 h-8" />
        <div className="flex flex-col">
          <span className="text-white text-[18px] font-semibold leading-tight">SentinelAI</span>
          <span className="text-blue-400 text-[10px] tracking-widest font-medium">ANOMALY DETECTION</span>
        </div>
      </div>
      
      <div className="flex items-center gap-6">
        <span className="text-white/70 font-mono text-sm">{time}</span>
        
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
