import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';
import { ArrowLeft, Save } from 'lucide-react';
import './ProcessForm.css';

interface Client {
  id: string;
  nome: string;
}

interface User {
  id: string;
  nome: string;
}

interface ProcessData {
  numeroCnj: string;
  vara: string;
  comarca: string;
  estado: string;
  tipoAcao: string;
  status: string;
  clientId: string;
  valorCausa: string;
}

export function ProcessForm() {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEditing = Boolean(id);

  const [loading, setLoading] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState('');

  const [form, setForm] = useState<ProcessData>({
    numeroCnj: '',
    vara: '',
    comarca: '',
    estado: '',
    tipoAcao: '',
    status: 'ATIVO',
    clientId: '',
    valorCausa: '',
  });

  const [assignedTo, setAssignedTo] = useState('');

  useEffect(() => {
    loadOptions();
    if (isEditing && id) {
      loadProcess(id);
    }
  }, [id, isEditing]);

  async function loadProcess(processId: string) {
    try {
      const response = await api.get(`/api/processes/${processId}`);
      const process = response.data.process;
      setForm({
        numeroCnj: process.numeroCnj || '',
        vara: process.vara || '',
        comarca: process.comarca || '',
        estado: process.estado || '',
        tipoAcao: process.tipoAcao || '',
        status: process.status || 'ATIVO',
        clientId: process.clientId || '',
        valorCausa: process.valorCausa ? String(process.valorCausa) : '',
      });
      setAssignedTo(process.assignedTo || '');
    } catch (err) {
      console.error('Erro ao carregar processo:', err);
    }
  }

  async function loadOptions() {
    try {
      const [clientsRes, usersRes] = await Promise.all([
        api.get('/api/clients?limit=1000'),
        api.get('/api/users?limit=1000'),
      ]);
      setClients(clientsRes.data.data);
      setUsers(usersRes.data.data);
    } catch (err) {
      console.error('Erro ao carregar opções:', err);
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
      const data = {
        vara: form.vara || undefined,
        comarca: form.comarca || undefined,
        estado: form.estado || undefined,
        tipoAcao: form.tipoAcao || undefined,
        status: form.status || undefined,
        clientId: form.clientId || undefined,
        valorCausa: form.valorCausa ? Number(form.valorCausa) : undefined,
      };

      if (isEditing && id) {
        await api.put(`/api/processes/${id}`, data);
        if (assignedTo) {
          await api.patch(`/api/processes/${id}/assign`, { userId: assignedTo });
        }
      } else {
        await api.post('/api/processes', {
          numeroCnj: form.numeroCnj,
          ...data,
        });
      }
      navigate('/processes');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Erro ao salvar processo');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="process-form-page">
      <div className="form-header">
        <button onClick={() => navigate(-1)} className="back-btn">
          <ArrowLeft size={20} />
        </button>
        <h1>{isEditing ? 'Editar Processo' : 'Novo Processo'}</h1>
      </div>

      <form onSubmit={handleSubmit} className="process-form">
        {error && <div className="error-message">{error}</div>}

        <div className="form-grid">
          <div className="form-group full">
            <label htmlFor="numeroCnj">Número CNJ *</label>
            <input
              type="text"
              id="numeroCnj"
              name="numeroCnj"
              value={form.numeroCnj}
              onChange={handleChange}
              placeholder="0000000-00.0000.0.00.0000"
              required={!isEditing}
              disabled={isEditing}
            />
          </div>

          <div className="form-group">
            <label htmlFor="clientId">Cliente</label>
            <select id="clientId" name="clientId" value={form.clientId} onChange={handleChange}>
              <option value="">Selecione um cliente</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="tipoAcao">Tipo de Ação</label>
            <input
              type="text"
              id="tipoAcao"
              name="tipoAcao"
              value={form.tipoAcao}
              onChange={handleChange}
              placeholder="Ex: Ação de Cobrança"
            />
          </div>

          <div className="form-group">
            <label htmlFor="vara">Vara</label>
            <input
              type="text"
              id="vara"
              name="vara"
              value={form.vara}
              onChange={handleChange}
              placeholder="Ex: 1ª Vara Cível"
            />
          </div>

          <div className="form-group">
            <label htmlFor="comarca">Comarca</label>
            <input
              type="text"
              id="comarca"
              name="comarca"
              value={form.comarca}
              onChange={handleChange}
              placeholder="Ex: São Paulo"
            />
          </div>

          <div className="form-group">
            <label htmlFor="estado">Estado</label>
            <input
              type="text"
              id="estado"
              name="estado"
              value={form.estado}
              onChange={handleChange}
              placeholder="Ex: SP"
              maxLength={2}
            />
          </div>

          <div className="form-group">
            <label htmlFor="valorCausa">Valor da Causa (R$)</label>
            <input
              type="number"
              id="valorCausa"
              name="valorCausa"
              value={form.valorCausa}
              onChange={handleChange}
              placeholder="0.00"
              step="0.01"
              min="0"
            />
          </div>

          {isEditing && (
            <>
              <div className="form-group">
                <label htmlFor="status">Status</label>
                <select id="status" name="status" value={form.status} onChange={handleChange}>
                  <option value="ATIVO">Ativo</option>
                  <option value="SUSPENSO">Suspenso</option>
                  <option value="ARQUIVADO">Arquivado</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="assignedTo">Advogado Responsável</label>
                <select
                  id="assignedTo"
                  name="assignedTo"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                >
                  <option value="">Não atribuído</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.nome}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        <div className="form-actions">
          <button type="button" onClick={() => navigate(-1)} className="btn-secondary">
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={loading}>
            <Save size={18} />
            {loading ? 'Salvando...' : isEditing ? 'Salvar Alterações' : 'Criar Processo'}
          </button>
        </div>
      </form>
    </div>
  );
}
