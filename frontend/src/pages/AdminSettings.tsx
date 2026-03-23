import { useEffect, useState, type FormEvent } from 'react';
import { Save, Shield } from 'lucide-react';
import api from '../services/api';
import { getApiErrorMessage } from '../services/error';
import './AdminSettings.css';

interface SettingsResponse {
  settings: {
    uploadLimitMb: number;
    updatedAt: string | null;
  };
  allowedUploadLimitsMb: number[];
}

export function AdminSettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadLimitMb, setUploadLimitMb] = useState<number>(20);
  const [allowedLimits, setAllowedLimits] = useState<number[]>([10, 20, 30, 40, 50]);
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    loadSettings();
  }, []);

  async function loadSettings() {
    try {
      const response = await api.get<SettingsResponse>('/api/admin/settings');
      setUploadLimitMb(response.data.settings.uploadLimitMb);
      setAllowedLimits(response.data.allowedUploadLimitsMb);
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao carregar configuracoes'));
    } finally {
      setLoading(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSuccessMessage('');

    try {
      const response = await api.put<SettingsResponse>('/api/admin/settings', { uploadLimitMb });
      setUploadLimitMb(response.data.settings.uploadLimitMb);
      setAllowedLimits(response.data.allowedUploadLimitsMb);
      setSuccessMessage('Configuracao salva com sucesso');
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao salvar configuracao'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="loading">Carregando...</div>;
  }

  return (
    <div className="admin-settings-page">
      <div className="page-header">
        <h1 className="page-title">Painel Admin</h1>
      </div>

      <form className="settings-card" onSubmit={handleSave}>
        <div className="settings-title">
          <Shield size={20} />
          <h2>Limite de upload de documentos</h2>
        </div>

        <p className="settings-description">
          Defina o tamanho maximo permitido para upload de documentos no sistema.
        </p>

        <div className="form-group">
          <label htmlFor="uploadLimitMb">Limite de arquivo</label>
          <select
            id="uploadLimitMb"
            value={uploadLimitMb}
            onChange={(e) => setUploadLimitMb(Number(e.target.value))}
            disabled={saving}
          >
            {allowedLimits.map((limit) => (
              <option key={limit} value={limit}>
                {limit}MB
              </option>
            ))}
          </select>
        </div>

        {successMessage && <div className="success-message">{successMessage}</div>}

        <button type="submit" className="btn-primary" disabled={saving}>
          <Save size={18} />
          {saving ? 'Salvando...' : 'Salvar configuracao'}
        </button>
      </form>
    </div>
  );
}
