import { Activity, AlertTriangle, ShieldOff, BarChart2, Brain } from 'lucide-react';
import { motion } from 'framer-motion';

export default function MetricsRow({ metrics, modelStatus }) {
  const { totalRequests, anomalyCount, blockedIPs, avgError } = metrics;

  // Threshold card data
  const threshold      = modelStatus?.threshold;
  const prevCycles     = modelStatus?.retrainCycles ?? 0;
  const hasFired       = threshold !== null && threshold !== undefined;

  // Colour logic: green = got tighter (lower), red = relaxed (higher), white = first
  const thresholdColor = !hasFired
    ? 'text-white'
    : prevCycles === 1
    ? 'text-white'
    : parseFloat(threshold) < parseFloat(modelStatus?._prev ?? threshold)
    ? 'text-green-400'
    : 'text-red-400';

  const AnimatedNumber = ({ value, className = '' }) => (
    <motion.span
      key={value}
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className={`text-3xl font-bold block ${className}`}
    >
      {value}
    </motion.span>
  );

  const getErrorColor = (err) => {
    const v = parseFloat(err);
    if (v > 0.65) return 'text-red-500';
    if (v >= 0.4)  return 'text-amber-400';
    return 'text-green-400';
  };

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">

      {/* Total Requests */}
      <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-blue-400" />
          <span className="text-white/50 text-xs uppercase tracking-wider">Total Requests</span>
        </div>
        <AnimatedNumber value={totalRequests} className="text-white" />
      </div>

      {/* Anomalies Detected */}
      <div className={`backdrop-blur border rounded-2xl p-5 flex flex-col gap-3 transition-colors duration-500 ${
        anomalyCount > 0 ? 'bg-red-500/10 border-red-500/20' : 'bg-white/5 border-white/10'
      }`}>
        <div className="flex items-center gap-2">
          <AlertTriangle className={`w-4 h-4 ${anomalyCount > 0 ? 'text-red-400' : 'text-blue-400'}`} />
          <span className="text-white/50 text-xs uppercase tracking-wider">Anomalies</span>
        </div>
        <AnimatedNumber value={anomalyCount} className={anomalyCount > 0 ? 'text-red-400' : 'text-white'} />
      </div>

      {/* Blocked IPs */}
      <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <ShieldOff className="w-4 h-4 text-amber-400" />
          <span className="text-white/50 text-xs uppercase tracking-wider">Blocked IPs</span>
        </div>
        <AnimatedNumber value={blockedIPs} className="text-white" />
      </div>

      {/* Avg Reconstruction Error */}
      <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-blue-400" />
          <span className="text-white/50 text-xs uppercase tracking-wider">Avg Error (60s)</span>
        </div>
        <AnimatedNumber value={avgError} className={getErrorColor(avgError)} />
      </div>

      {/* ── Threshold (live) — NEW ─────────────────────────────────────── */}
      <div className={`backdrop-blur border rounded-2xl p-5 flex flex-col gap-3 transition-colors duration-700 ${
        hasFired ? 'bg-violet-500/5 border-violet-500/20' : 'bg-white/5 border-white/10'
      }`}>
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-violet-400" />
          <span className="text-white/50 text-xs uppercase tracking-wider">Threshold (live)</span>
        </div>

        <AnimatedNumber
          value={hasFired ? parseFloat(threshold).toFixed(4) : '—'}
          className={hasFired ? thresholdColor : 'text-white/30'}
        />

        {/* Sub-label */}
        {hasFired ? (
          <span className="text-white/40 text-xs -mt-2">
            Retrain cycle #{prevCycles}
          </span>
        ) : (
          <span className="text-white/20 text-xs -mt-2">awaiting retrain</span>
        )}
      </div>

    </div>
  );
}
