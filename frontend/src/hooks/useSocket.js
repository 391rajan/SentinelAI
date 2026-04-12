import { useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import { getToken, clearToken } from '../context/AuthContext';

const SOCKET_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000';

export function useSocket() {
  const [isConnected, setIsConnected] = useState(false);
  const [metrics, setMetrics] = useState({
    totalRequests: 0,
    anomalyCount:  0,
    blockedIPs:    0,
    avgError:      0,
  });

  const [modelStatus, setModelStatus] = useState({
    threshold:     null,
    retrainCycles: 0,
    lastRetrainAt: null,
  });

  const [chartData, setChartData] = useState(() => {
    const now  = new Date();
    const data = [];
    for (let i = 59; i >= 0; i--) {
      const t = new Date(now.getTime() - i * 1000);
      data.push({
        time:  t.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        value: 0.05 + Math.random() * 0.4,
      });
    }
    return data;
  });

  const [anomalyFeed, setAnomalyFeed] = useState([]);

  useEffect(() => {
    // Pass the current JWT in the Socket.io handshake
    const socket = io(SOCKET_URL, {
      auth: { token: getToken() },
    });

    socket.on('connect', () => setIsConnected(true));
    socket.on('disconnect', () => setIsConnected(false));

    // Auth failure → force logout + redirect
    socket.on('connect_error', (err) => {
      if (
        err.message === 'Authentication required' ||
        err.message === 'Invalid token'
      ) {
        clearToken();
        window.location.href = '/login';
      }
    });

    socket.on('traffic_update', (data) => {
      const now = new Date();
      setChartData((prev) => {
        const next = [...prev.slice(1), {
          time:  now.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          value: data.errorScore || (0.05 + Math.random() * 0.4),
        }];
        return next;
      });
      setMetrics((prev) => ({ ...prev, totalRequests: prev.totalRequests + 1 }));
    });

    socket.on('anomaly_detected', (data) => {
      const now      = new Date();
      const newScore = data.reconstruction_error ?? data.reconstructionError ?? data.errorScore ?? (0.7 + Math.random() * 0.25);

      setChartData((prev) => {
        const next = [...prev.slice(1), {
          time:  now.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          value: newScore,
        }];
        return next;
      });

      setMetrics((prev) => ({
        ...prev,
        totalRequests: prev.totalRequests + 1,
        anomalyCount:  prev.anomalyCount + 1,
      }));

      setAnomalyFeed((prev) => [{
        id:         data.id || `${data.ip}-${Date.now()}`,
        ip:         data.ip || 'Unknown IP',
        endpoint:   data.endpoint || '/unknown',
        errorScore: newScore,
        timestamp:  data.detected_at || now.toISOString(),
      }, ...prev].slice(0, 20));
    });

    // Online-learning retrain notification
    socket.on('model_updated', (data) => {
      setModelStatus({
        threshold:     data.new_threshold,
        retrainCycles: data.cycle,
        lastRetrainAt: data.retrained_at,
      });
    });

    return () => { socket.disconnect(); };
  }, []);

  // Recalculate rolling average error
  useEffect(() => {
    if (chartData.length > 0) {
      const sum = chartData.reduce((acc, c) => acc + c.value, 0);
      setMetrics((prev) => ({
        ...prev,
        avgError: (sum / chartData.length).toFixed(2),
      }));
    }
  }, [chartData]);

  const blockIp = () => {
    setMetrics((prev) => ({ ...prev, blockedIPs: prev.blockedIPs + 1 }));
  };

  return { isConnected, chartData, metrics, anomalyFeed, modelStatus, setMetrics, blockIp };
}
