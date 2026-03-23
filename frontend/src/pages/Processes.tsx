import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { Plus, Search, FileText, Filter, Eye, Edit2, Trash2 } from 'lucide-react';
import './Processes.css';

interface Process {
  id: string;
  numeroCnj: string;
  vara: string;
  comarca: string;
  tipoAcao: string;
  status: string;
  client: { id: string; nome: string };
  assigned: { id: string; nome: string };
  createdAt: string;
}

export function Processes() {
  const [processes, setProcesses] = useState<Process[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    loadProcesses();
  }, [search, statusFilter]);

  async function loadProcesses() {
    try {
      const params = new URLSearchParams();
      if (search) params.append('search', search);
      if (statusFilter) params.append('status', statusFilter);

      const response = await api.get(`/api/processes?${params.toString()}`);
      setProcesses(response.data.data);
    } catch (error) {
      console.error('Erro ao carregar processos:', error);
    } finally {
      setLoading(false);
    }
  }

  async function handleArchive(id: string) {
    if (!confirm('Deseja arquivar este processo?')) return;

    try {
      await api.delete(`/api/processes/${id}`);
      loadProcesses();
    } catch (error) {
      console.error('Erro ao arquivar processo:', error);
    }
  }

  function getStatusBadge(status: string) {
    const badges: Record<string, { label: string; className: string }> = {
      ATIVO: { label: 'Ativo', className: 'badge-green' },
      ARQUIVADO: { label: 'Arquivado', className: 'badge-gray' },
      SUSPENSO: { label: 'Suspenso', className: 'badge-yellow' },
    };

    const badge = badges[status] || { label: status, className: 'badge-gray' };
    return <span className={`badge ${badge.className}`}>{badge.label}</span>;
  }

  return (
    <div className="processes-page">
      <div className="page-header">
        <h1 className="page-title">Processos</h1>
        <Link to="/processes/new" className="btn-primary">
          <Plus size={18} />
          <span>Novo Processo</span>
        </Link>
      </div>

      <div className="filters">
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Buscar por CNJ, vara, comarca..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-select">
          <Filter size={18} />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Todos os status</option>
            <option value="ATIVO">Ativo</option>
            <option value="ARQUIVADO">Arquivado</option>
            <option value="SUSPENSO">Suspenso</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="loading">Carregando...</div>
      ) : processes.length === 0 ? (
        <div className="empty-state">
          <FileText size={48} />
          <h3>Nenhum processo encontrado</h3>
          <p>Comece adicionando um novo processo.</p>
          <Link to="/processes/new" className="btn-primary">
            <Plus size={18} />
            <span>Novo Processo</span>
          </Link>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Número CNJ</th>
                <th>Cliente</th>
                <th>Tipo</th>
                <th>Responsável</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {processes.map((process) => (
                <tr key={process.id}>
                  <td>
                    <strong>{process.numeroCnj}</strong>
                  </td>
                  <td>{process.client?.nome || '-'}</td>
                  <td>{process.tipoAcao || '-'}</td>
                  <td>{process.assigned?.nome || '-'}</td>
                  <td>{getStatusBadge(process.status)}</td>
                  <td>
                    <div className="actions">
                      <Link to={`/processes/${process.id}`} className="action-btn view">
                        <Eye size={16} />
                      </Link>
                      <Link to={`/processes/${process.id}/edit`} className="action-btn edit">
                        <Edit2 size={16} />
                      </Link>
                      <button onClick={() => handleArchive(process.id)} className="action-btn delete">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
