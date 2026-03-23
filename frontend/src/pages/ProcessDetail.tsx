import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../services/api';
import { getApiErrorMessage } from '../services/error';
import {
  ArrowLeft, Edit2, FileText, Clock, Calendar, Paperclip, Plus, Check, X, Upload, Trash2, ExternalLink
} from 'lucide-react';
import './ProcessDetail.css';

interface Process {
  id: string;
  numeroCnj: string;
  vara: string;
  comarca: string;
  estado: string;
  tipoAcao: string;
  status: string;
  valorCausa: string;
  client: { id: string; nome: string; cpfCnpj: string };
  assigned: { id: string; nome: string; email: string };
  creator: { id: string; nome: string };
  movements: any[];
  deadlines: any[];
  hearings: any[];
  documents: any[];
  createdAt: string;
}

interface DocumentForm {
  nome: string;
  tipo: string;
}

export function ProcessDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [process, setProcess] = useState<Process | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('movements');
  const [showDocForm, setShowDocForm] = useState(false);
  const [docLoading, setDocLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docForm, setDocForm] = useState<DocumentForm>({
    nome: '',
    tipo: '',
  });

  useEffect(() => {
    loadProcess();
  }, [id]);

  async function loadProcess() {
    try {
      const response = await api.get(`/api/processes/${id}`);
      setProcess(response.data.process);
    } catch (error) {
      console.error('Erro ao carregar processo:', error);
    } finally {
      setLoading(false);
    }
  }

  async function updateDeadlineStatus(deadlineId: string, status: string) {
    try {
      await api.patch(`/api/deadlines/${deadlineId}/status`, { status });
      loadProcess();
    } catch (error) {
      console.error('Erro ao atualizar prazo:', error);
    }
  }

  async function updateHearingStatus(hearingId: string, status: string) {
    try {
      await api.patch(`/api/hearings/${hearingId}/status`, { status });
      loadProcess();
    } catch (error) {
      console.error('Erro ao atualizar audiência:', error);
    }
  }

  async function handleAddDocument(e: React.FormEvent) {
    e.preventDefault();
    if (!docForm.nome || !selectedFile) return;

    setDocLoading(true);
    try {
      const formData = new FormData();
      formData.append('nome', docForm.nome);
      if (docForm.tipo) {
        formData.append('tipo', docForm.tipo);
      }
      formData.append('arquivo', selectedFile);

      await api.post(`/api/processes/${id}/documents/upload`, formData);
      setDocForm({ nome: '', tipo: '' });
      setSelectedFile(null);
      setShowDocForm(false);
      loadProcess();
    } catch (error) {
      console.error('Erro ao adicionar documento:', error);
      alert(getApiErrorMessage(error, 'Erro ao adicionar documento'));
    } finally {
      setDocLoading(false);
    }
  }

  async function handleDeleteDocument(docId: string) {
    if (!confirm('Deseja remover este documento?')) return;

    try {
      await api.delete(`/api/documents/${docId}`);
      loadProcess();
    } catch (error) {
      console.error('Erro ao remover documento:', error);
      alert(getApiErrorMessage(error, 'Erro ao remover documento'));
    }
  }

  if (loading) return <div className="loading">Carregando...</div>;
  if (!process) return <div className="loading">Processo não encontrado</div>;

  const tabs = [
    { id: 'movements', label: 'Andamentos', icon: FileText, count: process.movements.length },
    { id: 'deadlines', label: 'Prazos', icon: Clock, count: process.deadlines.length },
    { id: 'hearings', label: 'Audiências', icon: Calendar, count: process.hearings.length },
    { id: 'documents', label: 'Documentos', icon: Paperclip, count: process.documents.length },
  ];

  return (
    <div className="process-detail-page">
      <div className="detail-header">
        <div className="header-left">
          <button onClick={() => navigate(-1)} className="back-btn">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1>{process.numeroCnj}</h1>
            <span className={`badge ${process.status === 'ATIVO' ? 'badge-green' : 'badge-gray'}`}>
              {process.status}
            </span>
          </div>
        </div>
        <Link to={`/processes/${id}/edit`} className="btn-primary">
          <Edit2 size={18} />
          <span>Editar</span>
        </Link>
      </div>

      <div className="detail-info">
        <div className="info-card">
          <h3>Informações Gerais</h3>
          <div className="info-grid">
            <div className="info-item">
              <label>Cliente</label>
              <span>{process.client?.nome || '-'}</span>
            </div>
            <div className="info-item">
              <label>Tipo de Ação</label>
              <span>{process.tipoAcao || '-'}</span>
            </div>
            <div className="info-item">
              <label>Vara</label>
              <span>{process.vara || '-'}</span>
            </div>
            <div className="info-item">
              <label>Comarca</label>
              <span>{process.comarca || '-'}</span>
            </div>
            <div className="info-item">
              <label>Estado</label>
              <span>{process.estado || '-'}</span>
            </div>
            <div className="info-item">
              <label>Valor da Causa</label>
              <span>{process.valorCausa ? `R$ ${Number(process.valorCausa).toLocaleString('pt-BR')}` : '-'}</span>
            </div>
            <div className="info-item">
              <label>Responsável</label>
              <span>{process.assigned?.nome || '-'}</span>
            </div>
            <div className="info-item">
              <label>Criado por</label>
              <span>{process.creator?.nome || '-'}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <tab.icon size={18} />
            <span>{tab.label}</span>
            <span className="tab-count">{tab.count}</span>
          </button>
        ))}
      </div>

      <div className="tab-content">
        {activeTab === 'movements' && (
          <div className="movements-list">
            {process.movements.length === 0 ? (
              <div className="empty-tab">
                <FileText size={32} />
                <p>Nenhum andamento registrado</p>
              </div>
            ) : (
              process.movements.map((m) => (
                <div key={m.id} className="movement-item">
                  <div className="movement-date">
                    {new Date(m.data).toLocaleDateString('pt-BR')}
                  </div>
                  <div className="movement-desc">{m.descricao}</div>
                  <div className="movement-author">{m.creator?.nome}</div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'deadlines' && (
          <div className="deadlines-list">
            {process.deadlines.length === 0 ? (
              <div className="empty-tab">
                <Clock size={32} />
                <p>Nenhum prazo cadastrado</p>
              </div>
            ) : (
              process.deadlines.map((d) => (
                <div key={d.id} className={`deadline-item ${d.status.toLowerCase()}`}>
                  <div className="deadline-info">
                    <span className="deadline-desc">{d.descricao}</span>
                    <span className="deadline-date">
                      {new Date(d.dataPrazo).toLocaleDateString('pt-BR')}
                    </span>
                    <span className="deadline-responsible">{d.responsavel?.nome}</span>
                  </div>
                  <div className="deadline-actions">
                    {d.status === 'PENDENTE' && (
                      <>
                        <button onClick={() => updateDeadlineStatus(d.id, 'CUMPRIDO')} className="action-btn-green" title="Marcar como cumprido">
                          <Check size={16} />
                        </button>
                        <button onClick={() => updateDeadlineStatus(d.id, 'DESCUMPRIDO')} className="action-btn-red" title="Marcar como descumprido">
                          <X size={16} />
                        </button>
                      </>
                    )}
                    <span className={`badge badge-${d.status === 'CUMPRIDO' ? 'green' : d.status === 'DESCUMPRIDO' ? 'red' : 'yellow'}`}>
                      {d.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'hearings' && (
          <div className="hearings-list">
            {process.hearings.length === 0 ? (
              <div className="empty-tab">
                <Calendar size={32} />
                <p>Nenhuma audiência agendada</p>
              </div>
            ) : (
              process.hearings.map((h) => (
                <div key={h.id} className="hearing-item">
                  <div className="hearing-info">
                    <span className="hearing-type">{h.tipo || 'Audiência'}</span>
                    <span className="hearing-date">
                      {new Date(h.dataHora).toLocaleString('pt-BR')}
                    </span>
                    <span className="hearing-location">{h.local || 'Virtual'}</span>
                  </div>
                  <div className="hearing-actions">
                    {h.status === 'AGENDADA' && (
                      <>
                        <button onClick={() => updateHearingStatus(h.id, 'REALIZADA')} className="action-btn-green" title="Marcar como realizada">
                          <Check size={16} />
                        </button>
                        <button onClick={() => updateHearingStatus(h.id, 'ADIADA')} className="action-btn-yellow" title="Adiar">
                          <Clock size={16} />
                        </button>
                      </>
                    )}
                    <span className={`badge badge-${h.status === 'REALIZADA' ? 'green' : h.status === 'ADIADA' ? 'yellow' : 'blue'}`}>
                      {h.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'documents' && (
          <div className="documents-list">
            <div className="tab-header">
              <button 
                className="btn-add-document" 
                onClick={() => setShowDocForm(!showDocForm)}
              >
                <Plus size={18} />
                <span>{showDocForm ? 'Cancelar' : 'Anexar Documento'}</span>
              </button>
            </div>

            {showDocForm && (
              <form className="document-form" onSubmit={handleAddDocument}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Nome do Documento *</label>
                    <input
                      type="text"
                      value={docForm.nome}
                      onChange={(e) => setDocForm({ ...docForm, nome: e.target.value })}
                      placeholder="Ex: Petição Inicial"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Tipo</label>
                    <select
                      value={docForm.tipo}
                      onChange={(e) => setDocForm({ ...docForm, tipo: e.target.value })}
                    >
                      <option value="">Selecione</option>
                      <option value="Petição">Petição</option>
                      <option value="Decisão">Decisão</option>
                      <option value="Sentença">Sentença</option>
                      <option value="Ata">Ata</option>
                      <option value="Contrato">Contrato</option>
                      <option value="Documento">Documento</option>
                      <option value="Outro">Outro</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>Upload de documento *</label>
                  <input
                    type="file"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setSelectedFile(file);
                    }}
                    required
                  />
                  <small className="form-hint">Selecione um arquivo do seu computador para enviar.</small>
                  <small className="form-hint">Links externos nao sao aceitos para upload.</small>
                  <span className="file-placeholder">
                    {selectedFile ? selectedFile.name : 'Nenhum arquivo selecionado'}
                  </span>
                </div>
                <button type="submit" className="btn-primary" disabled={docLoading}>
                  <Upload size={18} />
                  {docLoading ? 'Enviando...' : 'Anexar'}
                </button>
              </form>
            )}

            {process.documents.length === 0 && !showDocForm ? (
              <div className="empty-tab">
                <Paperclip size={32} />
                <p>Nenhum documento anexado</p>
              </div>
            ) : (
              process.documents.map((doc) => (
                <div key={doc.id} className="document-item">
                  <Paperclip size={18} />
                  <div className="document-info">
                    <span className="document-name">{doc.nome}</span>
                    <span className="document-meta">
                      {doc.tipo || 'Documento'} • Enviado por {doc.uploader?.nome || 'Usuário'}
                    </span>
                  </div>
                  <div className="document-actions">
                    <a 
                      href={doc.urlArquivo} 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      className="action-btn view"
                      title="Abrir documento"
                    >
                      <ExternalLink size={16} />
                    </a>
                    <button 
                      onClick={() => handleDeleteDocument(doc.id)} 
                      className="action-btn delete"
                      title="Remover documento"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
