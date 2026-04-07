import { motion } from 'framer-motion';
import { useSocket } from './hooks/useSocket';
import Header from './components/Header';
import MetricsRow from './components/MetricsRow';
import TrafficChart from './components/TrafficChart';
import AnomalyFeed from './components/AnomalyFeed';

export default function App() {
  const { isConnected, chartData, metrics, anomalyFeed, blockIp } = useSocket();

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white relative">
      <div 
        className="absolute inset-0 z-0 opacity-20 pointer-events-none" 
        style={{
          backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(255,255,255,0.15) 1px, transparent 0)',
          backgroundSize: '24px 24px'
        }}
      />
      
      <div className="relative z-10 flex flex-col min-h-screen">
        <Header isConnected={isConnected} />
        
        <main className="flex-1 max-w-[1400px] w-full mx-auto px-6 py-8 space-y-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
            className="space-y-6"
          >
            <MetricsRow metrics={metrics} />
            <TrafficChart data={chartData} />
            <AnomalyFeed feed={anomalyFeed} onBlockIp={blockIp} />
          </motion.div>
        </main>
      </div>
    </div>
  );
}
