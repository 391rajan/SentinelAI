import { useRef, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
  Legend
} from 'chart.js';
import { Line } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
  Legend
);

export default function TrafficChart({ data }) {
  const chartRef = useRef(null);
  const [gradient, setGradient] = useState(null);

  useEffect(() => {
    if (chartRef.current) {
      const chart = chartRef.current;
      const ctx = chart.ctx;
      const gradientBg = ctx.createLinearGradient(0, 0, 0, 400);
      gradientBg.addColorStop(0, 'rgba(59,130,246,0.2)');
      gradientBg.addColorStop(1, 'rgba(59,130,246,0)');
      setGradient(gradientBg);
    }
  }, []);

  const hasRecentAnomaly = data.some((point, i) => i > data.length - 5 && point.value > 0.65);

  const chartData = {
    labels: data.map(d => d.time),
    datasets: [
      {
        label: 'Reconstruction Error',
        data: data.map(d => d.value),
        fill: true,
        backgroundColor: gradient || 'rgba(59,130,246,0.1)',
        borderColor: '#3B82F6',
        borderWidth: 2,
        tension: 0.4,
        pointBackgroundColor: data.map(d => d.value > 0.65 ? '#EF4444' : '#3B82F6'),
        pointBorderColor: 'transparent',
        pointRadius: 4,
        pointHoverRadius: 6,
      }
    ]
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 0 },
    scales: {
      y: {
        min: 0,
        max: 1,
        grid: { color: 'rgba(255,255,255,0.05)' },
        ticks: { color: 'rgba(255,255,255,0.4)' }
      },
      x: {
        grid: { display: false },
        ticks: { color: 'rgba(255,255,255,0.4)', maxTicksLimit: 10 }
      }
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: 'rgba(0,0,0,0.8)',
        titleColor: '#fff',
        bodyColor: '#fff',
        borderColor: 'rgba(255,255,255,0.1)',
        borderWidth: 1
      }
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }} 
      animate={{ opacity: 1, y: 0 }} 
      transition={{ delay: 0.2 }}
      className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-5 w-full flex flex-col"
    >
      <div className="flex items-center gap-2 mb-4">
        <h3 className="text-white/70 text-sm font-medium">Reconstruction Error — Live Feed</h3>
        {hasRecentAnomaly && (
          <motion.div 
            className="w-2 h-2 rounded-full bg-red-500"
            animate={{ opacity: [1, 0, 1] }} 
            transition={{ repeat: Infinity, duration: 1 }}
          />
        )}
      </div>
      <div className="w-full h-[300px]">
        <Line ref={chartRef} data={chartData} options={chartOptions} />
      </div>
    </motion.div>
  );
}
