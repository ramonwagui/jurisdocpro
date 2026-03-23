import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { getApiErrorMessage } from '../services/error';
import { Plus, UserCircle, Trash2, Edit2 } from 'lucide-react';
import './Users.css';

interface User {
  id: string;
  nome: string;
  email: string;
  cargo: string;
  createdAt: string;
}

export function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadUsers();
  }, []);

  async function loadUsers() {
    try {
      const response = await api.get('/api/users?limit=1000');
      setUsers(response.data.data);
    } catch (error) {
      console.error('Erro ao carregar usuários:', error);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Deseja remover este usuário?')) return;

    try {
      await api.delete(`/api/users/${id}`);
      loadUsers();
    } catch (error) {
      console.error('Erro ao remover usuário:', error);
      alert(getApiErrorMessage(error, 'Erro ao remover usuário'));
    }
  }

  function getCargoLabel(cargo: string) {
    const labels: Record<string, string> = {
      ADMIN: 'Administrador',
      SUPERVISOR: 'Supervisor',
      ADVOGADO: 'Advogado',
      SECRETARIO: 'Secretário',
    };
    return labels[cargo] || cargo;
  }

  function getCargoBadgeClass(cargo: string) {
    const classes: Record<string, string> = {
      ADMIN: 'badge-red',
      SUPERVISOR: 'badge-purple',
      ADVOGADO: 'badge-blue',
      SECRETARIO: 'badge-gray',
    };
    return classes[cargo] || 'badge-gray';
  }

  return (
    <div className="users-page">
      <div className="page-header">
        <h1 className="page-title">Usuários</h1>
        <Link to="/users/new" className="btn-primary">
          <Plus size={18} />
          <span>Novo Usuário</span>
        </Link>
      </div>

      {loading ? (
        <div className="loading">Carregando...</div>
      ) : users.length === 0 ? (
        <div className="empty-state">
          <UserCircle size={48} />
          <h3>Nenhum usuário encontrado</h3>
          <p>Clique em "Novo Usuário" para adicionar.</p>
          <Link to="/users/new" className="btn-primary">
            <Plus size={18} />
            <span>Novo Usuário</span>
          </Link>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Email</th>
                <th>Cargo</th>
                <th>Cadastrado em</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td><strong>{user.nome}</strong></td>
                  <td>{user.email}</td>
                  <td>
                    <span className={`badge ${getCargoBadgeClass(user.cargo)}`}>
                      {getCargoLabel(user.cargo)}
                    </span>
                  </td>
                  <td>{new Date(user.createdAt).toLocaleDateString('pt-BR')}</td>
                  <td>
                    <div className="actions">
                      <Link to={`/users/${user.id}/edit`} className="action-btn edit">
                        <Edit2 size={16} />
                      </Link>
                      <button onClick={() => handleDelete(user.id)} className="action-btn delete">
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
