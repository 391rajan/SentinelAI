import { useState, useEffect } from 'react';
import { io } from 'socket.io-client';

const URL = 'http://localhost:3000';

export function useSocket() {
  const [isConnected, setIsConnected] = useState(false);
  const [metrics, setMetrics] = useState({
    totalRequests: 0,
    anomalyCount: 0,
    blockedIPs: 0,
    avgError: 0
  });

  const [chartData, setChartData] = useState(() => {
    // Generate 60 mock points
    const now = new Date();
    const data = [];
    for (let i = 59; i >= 0; i--) {
      const time = new Date(now.getTime() - i * 1000);
      data.push({
        time: time.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        value: 0.05 + Math.random() * 0.4 
      });
    }
    return data;
  });

  const [anomalyFeed, setAnomalyFeed] = useState([]);

  useEffect(() => {
    const socket = io(URL);

    socket.on('connect', () => setIsConnected(true));
    socket.on('disconnect', () => setIsConnected(false));

    socket.on('traffic_update', (data) => {
      // Normal traffic
      const now = new Date();
      setChartData(prev => {
        const next = [...prev.slice(1), { 
          time: now.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          value: data.errorScore || (0.05 + Math.random() * 0.4)
        }];
        return next;
      });
      setMetrics(prev => ({ ...prev, totalRequests: prev.totalRequests + 1 }));
    });

    socket.on('anomaly_detected', (data) => {
      // Server sends: { ip, reconstruction_error, endpoint, detected_at }
      const now = new Date();
      // Map snake_case from server → local variable
      const newScore = data.reconstruction_error ?? data.reconstructionError ?? data.errorScore ?? (0.7 + Math.random() * 0.25);
      
      setChartData(prev => {
        const next = [...prev.slice(1), { 
          time: now.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          value: newScore
        }];
        return next;
      });

      setMetrics(prev => ({ 
        ...prev, 
        totalRequests: prev.totalRequests + 1,
        anomalyCount: prev.anomalyCount + 1,
        // avgError is recalculated from chartData in the second useEffect
      }));

      const newAnomaly = {
        id: data.id || `${data.ip}-${Date.now()}`,
        ip: data.ip || 'Unknown IP',
        endpoint: data.endpoint || '/unknown',
        errorScore: newScore,
        timestamp: data.detected_at || now.toISOString(),
      };

      setAnomalyFeed(prev => [newAnomaly, ...prev].slice(0, 20));
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Recalculate average error whenever chart data updates
  useEffect(() => {
    if (chartData.length > 0) {
      const sum = chartData.reduce((acc, curr) => acc + curr.value, 0);
      setMetrics(prev => ({
        ...prev,
        avgError: (sum / chartData.length).toFixed(2)
      }));
    }
  }, [chartData]);

  const blockIp = () => {
    setMetrics(prev => ({ ...prev, blockedIPs: prev.blockedIPs + 1 }));
  };

  return { isConnected, chartData, metrics, anomalyFeed, setMetrics, blockIp };
}
