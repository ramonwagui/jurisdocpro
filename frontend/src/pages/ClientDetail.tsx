import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Paperclip, Save, Trash2, Upload } from 'lucide-react';
import api from '../services/api';
import { getApiErrorMessage } from '../services/error';
import './ClientDetail.css';

interface ClientProcess {
  id: string;
  numeroCnj: string;
  tipoAcao: string | null;
  status: string;
  createdAt: string;
}

interface ClientDocument {
  id: string;
  nome: string;
  tipo: string | null;
  urlArquivo: string;
  createdAt: string;
  uploader?: { id: string; nome: string } | null;
}

interface ClientDetailData {
  id: string;
  nome: string;
  cpfCnpj: string | null;
  email: string | null;
  telefone: string | null;
  endereco: string | null;
  createdAt: string;
  _count: { processes: number };
  processes: ClientProcess[];
  documents: ClientDocument[];
}

interface ClientEditForm {
  nome: string;
  cpfCnpj: string;
  email: string;
  telefone: string;
  endereco: string;
}

export function ClientDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [client, setClient] = useState<ClientDetailData | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docName, setDocName] = useState('');
  const [docType, setDocType] = useState('');
  const [editForm, setEditForm] = useState<ClientEditForm>({
    nome: '',
    cpfCnpj: '',
    email: '',
    telefone: '',
    endereco: '',
  });

  useEffect(() => {
    loadClient();
  }, [id]);

  async function loadClient() {
    if (!id) return;

    setLoading(true);
    setLoadError(null);
    try {
      const response = await api.get<{ client: ClientDetailData }>(`/api/clients/${id}`);
      const loadedClient = response.data.client;
      setClient(loadedClient);
      setEditForm({
        nome: loadedClient.nome,
        cpfCnpj: loadedClient.cpfCnpj || '',
        email: loadedClient.email || '',
        telefone: loadedClient.telefone || '',
        endereco: loadedClient.endereco || '',
      });
    } catch (error) {
      setLoadError(getApiErrorMessage(error, 'Erro ao carregar cliente'));
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveClient(e: FormEvent) {
    e.preventDefault();
    if (!id) return;

    if (editForm.nome.trim().length < 2) {
      alert('Nome deve ter pelo menos 2 caracteres');
      return;
    }

    setSaving(true);
    try {
      await api.put(`/api/clients/${id}`, {
        nome: editForm.nome.trim(),
        cpfCnpj: editForm.cpfCnpj.trim() || undefined,
        email: editForm.email.trim() || undefined,
        telefone: editForm.telefone.trim() || undefined,
        endereco: editForm.endereco.trim() || undefined,
      });

      await loadClient();
      alert('Dados do cliente atualizados com sucesso');
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao atualizar dados do cliente'));
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadDocument(e: FormEvent) {
    e.preventDefault();
    if (!id || !selectedFile) {
      alert('Selecione um arquivo para upload');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      if (docName.trim()) formData.append('nome', docName.trim());
      if (docType.trim()) formData.append('tipo', docType.trim());
      formData.append('arquivo', selectedFile);

      await api.post(`/api/clients/${id}/documents/upload`, formData);
      setSelectedFile(null);
      setDocName('');
      setDocType('');
      await loadClient();
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao enviar documento do cliente'));
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteDocument(documentId: string) {
    if (!confirm('Deseja remover este documento do cliente?')) return;

    try {
      await api.delete(`/api/clients/documents/${documentId}`);
      await loadClient();
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao remover documento do cliente'));
    }
  }

  if (loading) {
    return <div className="loading">Carregando...</div>;
  }

  if (loadError) {
    return (
      <div className="client-detail-page">
        <section className="client-card info-card">
          <h3>Nao foi possivel abrir o cliente</h3>
          <p className="empty-inline">{loadError}</p>
          <div className="client-error-actions">
            <button type="button" className="btn-secondary" onClick={() => navigate('/clients')}>
              Voltar para clientes
            </button>
            <button type="button" className="btn-primary" onClick={loadClient}>
              Tentar novamente
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!client) {
    return null;
  }

  return (
    <div className="client-detail-page">
      <div className="page-header">
        <div className="client-detail-title-wrap">
          <button className="back-btn" onClick={() => navigate('/clients')}>
            <ArrowLeft size={18} />
          </button>
          <h1 className="page-title">{client.nome}</h1>
        </div>
      </div>

      <div className="client-detail-grid">
        <section className="client-card info-card">
          <h3>Dados do cliente</h3>
          <form className="client-edit-form" onSubmit={handleSaveClient}>
            <label>
              Nome
              <input
                type="text"
                value={editForm.nome}
                onChange={(e) => setEditForm((prev) => ({ ...prev, nome: e.target.value }))}
                required
                minLength={2}
              />
            </label>
            <label>
              CPF/CNPJ
              <input
                type="text"
                value={editForm.cpfCnpj}
                onChange={(e) => setEditForm((prev) => ({ ...prev, cpfCnpj: e.target.value }))}
                placeholder="Opcional"
              />
            </label>
            <label>
              Email
              <input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="Opcional"
              />
            </label>
            <label>
              Telefone
              <input
                type="text"
                value={editForm.telefone}
                onChange={(e) => setEditForm((prev) => ({ ...prev, telefone: e.target.value }))}
                placeholder="Opcional"
              />
            </label>
            <label className="client-edit-form-address">
              Endereco
              <input
                type="text"
                value={editForm.endereco}
                onChange={(e) => setEditForm((prev) => ({ ...prev, endereco: e.target.value }))}
                placeholder="Opcional"
              />
            </label>

            <div className="client-info-grid">
              <p><strong>Total de processos:</strong> {client._count.processes}</p>
              <p><strong>Cadastrado em:</strong> {new Date(client.createdAt).toLocaleString('pt-BR')}</p>
            </div>

            <button type="submit" className="btn-primary" disabled={saving}>
              <Save size={16} />
              {saving ? 'Salvando...' : 'Salvar dados do cliente'}
            </button>
          </form>
        </section>

        <section className="client-card info-card">
          <h3>Upload de documentação</h3>
          <form className="client-doc-form" onSubmit={handleUploadDocument}>
            <input
              type="text"
              placeholder="Nome do documento (opcional)"
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
            />
            <input
              type="text"
              placeholder="Tipo (opcional)"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
            />
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              required
            />
            <small>Formatos aceitos: PDF, DOC, DOCX</small>
            <button type="submit" className="btn-primary" disabled={uploading}>
              <Upload size={16} />
              {uploading ? 'Enviando...' : 'Enviar documento'}
            </button>
          </form>
        </section>
      </div>

      <section className="client-card table-container">
        <div className="client-section-header">
          <h3>
            <Paperclip size={16} /> Documentos do cliente
          </h3>
        </div>

        {client.documents.length === 0 ? (
          <p className="empty-inline">Nenhum documento enviado para este cliente.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Tipo</th>
                <th>Uploader</th>
                <th>Data</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {client.documents.map((document) => (
                <tr key={document.id}>
                  <td>{document.nome}</td>
                  <td>{document.tipo || '-'}</td>
                  <td>{document.uploader?.nome || '-'}</td>
                  <td>{new Date(document.createdAt).toLocaleString('pt-BR')}</td>
                  <td>
                    <div className="actions">
                      <a href={document.urlArquivo} target="_blank" rel="noreferrer" className="action-btn view">
                        <Download size={16} />
                      </a>
                      <button className="action-btn delete" onClick={() => handleDeleteDocument(document.id)}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="client-card table-container">
        <div className="client-section-header">
          <h3>Processos vinculados</h3>
        </div>

        {client.processes.length === 0 ? (
          <p className="empty-inline">Nenhum processo vinculado a este cliente.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Número CNJ</th>
                <th>Tipo de ação</th>
                <th>Status</th>
                <th>Criado em</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {client.processes.map((process) => (
                <tr key={process.id}>
                  <td>{process.numeroCnj}</td>
                  <td>{process.tipoAcao || '-'}</td>
                  <td>{process.status}</td>
                  <td>{new Date(process.createdAt).toLocaleDateString('pt-BR')}</td>
                  <td>
                    <Link to={`/processes/${process.id}`} className="btn-secondary btn-sm-link">Abrir</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
