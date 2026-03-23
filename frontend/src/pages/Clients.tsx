import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { Plus, Search, Users, Eye, Trash2 } from 'lucide-react';
import './Clients.css';

interface Client {
  id: string;
  nome: string;
  cpfCnpj: string;
  email: string;
  telefone: string;
  _count: { processes: number };
  createdAt: string;
}

export function Clients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    loadClients();
  }, [search]);

  async function loadClients() {
    try {
      const params = new URLSearchParams();
      if (search) params.append('search', search);

      const response = await api.get(`/api/clients?${params.toString()}`);
      setClients(response.data.data);
    } catch (error) {
      console.error('Erro ao carregar clientes:', error);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Deseja remover este cliente?')) return;

    try {
      await api.delete(`/api/clients/${id}`);
      loadClients();
    } catch (error) {
      console.error('Erro ao remover cliente:', error);
    }
  }

  return (
    <div className="clients-page">
      <div className="page-header">
        <h1 className="page-title">Clientes</h1>
        <Link to="/clients/new" className="btn-primary">
          <Plus size={18} />
          <span>Novo Cliente</span>
        </Link>
      </div>

      <div className="filters">
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Buscar por nome, CPF/CNPJ, email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="loading">Carregando...</div>
      ) : clients.length === 0 ? (
        <div className="empty-state">
          <Users size={48} />
          <h3>Nenhum cliente encontrado</h3>
          <p>Comece adicionando um novo cliente.</p>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>CPF/CNPJ</th>
                <th>Email</th>
                <th>Telefone</th>
                <th>Processos</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => (
                <tr key={client.id}>
                  <td><strong>{client.nome}</strong></td>
                  <td>{client.cpfCnpj || '-'}</td>
                  <td>{client.email || '-'}</td>
                  <td>{client.telefone || '-'}</td>
                  <td>{client._count.processes}</td>
                  <td>
                    <div className="actions">
                      <Link to={`/clients/${client.id}`} className="action-btn view">
                        <Eye size={16} />
                      </Link>
                      <button onClick={() => handleDelete(client.id)} className="action-btn delete">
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
