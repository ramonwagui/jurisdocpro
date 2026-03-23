import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';
import { ArrowLeft, Save } from 'lucide-react';
import './UserForm.css';

interface UserData {
  id?: string;
  nome: string;
  email: string;
  cargo: string;
}

export function UserForm() {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEditing = Boolean(id);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState<UserData>({
    nome: '',
    email: '',
    cargo: 'ADVOGADO',
  });

  const [senha, setSenha] = useState('');

  useEffect(() => {
    if (isEditing && id) {
      loadUser(id);
    }
  }, [id, isEditing]);

  async function loadUser(userId: string) {
    try {
      const response = await api.get(`/api/users/${userId}`);
      const user = response.data.user;
      setForm({
        id: user.id,
        nome: user.nome,
        email: user.email,
        cargo: user.cargo,
      });
    } catch (error) {
      console.error('Erro ao carregar usuário:', error);
    }
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (isEditing && id) {
        const updateData = { ...form };
        await api.put(`/api/users/${id}`, updateData);
      } else {
        if (!senha || senha.length < 6) {
          setError('Senha deve ter pelo menos 6 caracteres');
          setLoading(false);
          return;
        }
        await api.post('/api/auth/register', { ...form, senha });
      }
      navigate('/users');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erro ao salvar usuário');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="user-form-page">
      <div className="form-header">
        <button onClick={() => navigate(-1)} className="back-btn">
          <ArrowLeft size={20} />
        </button>
        <h1>{isEditing ? 'Editar Usuário' : 'Novo Usuário'}</h1>
      </div>

      <form onSubmit={handleSubmit} className="user-form">
        {error && <div className="error-message">{error}</div>}

        <div className="form-group">
          <label htmlFor="nome">Nome *</label>
          <input
            type="text"
            id="nome"
            name="nome"
            value={form.nome}
            onChange={handleChange}
            placeholder="Nome completo"
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="email">Email *</label>
          <input
            type="email"
            id="email"
            name="email"
            value={form.email}
            onChange={handleChange}
            placeholder="email@exemplo.com"
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="cargo">Cargo *</label>
          <select
            id="cargo"
            name="cargo"
            value={form.cargo}
            onChange={handleChange}
            required
          >
            <option value="ADVOGADO">Advogado</option>
            <option value="SECRETARIO">Secretário</option>
            <option value="SUPERVISOR">Supervisor</option>
            <option value="ADMIN">Administrador</option>
          </select>
        </div>

        {!isEditing && (
          <div className="form-group">
            <label htmlFor="senha">Senha *</label>
            <input
              type="password"
              id="senha"
              name="senha"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              required
              minLength={6}
            />
          </div>
        )}

        <div className="form-actions">
          <button type="button" onClick={() => navigate(-1)} className="btn-secondary">
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={loading}>
            <Save size={18} />
            {loading ? 'Salvando...' : isEditing ? 'Salvar Alterações' : 'Criar Usuário'}
          </button>
        </div>
      </form>
    </div>
  );
}
