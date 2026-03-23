import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { FileText, Users, Clock, Calendar, AlertTriangle, CheckCircle } from 'lucide-react';
import './Dashboard.css';

interface DashboardData {
  totalProcesses: number;
  activeProcesses: number;
  archivedProcesses: number;
  suspendedProcesses: number;
  totalClients: number;
  pendingDeadlines: number;
  upcomingHearings: number;
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboard();
  }, []);

  async function loadDashboard() {
    try {
      const [processesRes, clientsRes] = await Promise.all([
        api.get('/api/processes?limit=1000'),
        api.get('/api/clients?limit=1000'),
      ]);

      const processes = processesRes.data.data;
      const clients = clientsRes.data.data;

      setData({
        totalProcesses: processes.length,
        activeProcesses: processes.filter((p: any) => p.status === 'ATIVO').length,
        archivedProcesses: processes.filter((p: any) => p.status === 'ARQUIVADO').length,
        suspendedProcesses: processes.filter((p: any) => p.status === 'SUSPENSO').length,
        totalClients: clients.length,
        pendingDeadlines: processes.reduce((acc: number, p: any) => acc + (p._count?.deadlines || 0), 0),
        upcomingHearings: processes.reduce((acc: number, p: any) => acc + (p._count?.hearings || 0), 0),
      });
    } catch (error) {
      console.error('Erro ao carregar dashboard:', error);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return <div className="loading">Carregando...</div>;
  }

  return (
    <div className="dashboard">
      <h1 className="page-title">Dashboard</h1>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon blue">
            <FileText size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">{data?.totalProcesses || 0}</span>
            <span className="stat-label">Total de Processos</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon green">
            <CheckCircle size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">{data?.activeProcesses || 0}</span>
            <span className="stat-label">Processos Ativos</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon orange">
            <Users size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">{data?.totalClients || 0}</span>
            <span className="stat-label">Clientes</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon red">
            <AlertTriangle size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">{data?.pendingDeadlines || 0}</span>
            <span className="stat-label">Prazos Pendentes</span>
          </div>
        </div>
      </div>

      <div className="quick-actions">
        <h2>Ações Rápidas</h2>
        <div className="actions-grid">
          <Link to="/processes" className="action-card">
            <FileText size={32} />
            <span>Ver Processos</span>
          </Link>
          <Link to="/clients" className="action-card">
            <Users size={32} />
            <span>Ver Clientes</span>
          </Link>
          <Link to="/processes/new" className="action-card">
            <Clock size={32} />
            <span>Novo Processo</span>
          </Link>
          <Link to="/clients/new" className="action-card">
            <Calendar size={32} />
            <span>Novo Cliente</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
