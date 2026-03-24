import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../services/api';
import { getApiErrorMessage } from '../services/error';
import {
  ArrowLeft, Edit2, FileText, Clock, Calendar, Paperclip, Plus, Check, X, Upload, Trash2, ExternalLink, Link2, Copy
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

interface MovementForm {
  data: string;
  descricao: string;
}

interface DeadlineForm {
  descricao: string;
  dataPrazo: string;
  responsavelId: string;
}

interface HearingForm {
  tipo: string;
  dataHora: string;
  local: string;
  linkVirtual: string;
}

interface ProcessAccessLink {
  id: string;
  expiresAt: string;
  revokedAt: string | null;
  lastAccessAt: string | null;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
}

export function ProcessDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [process, setProcess] = useState<Process | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('movements');
  const [showMovementForm, setShowMovementForm] = useState(false);
  const [showDeadlineForm, setShowDeadlineForm] = useState(false);
  const [showHearingForm, setShowHearingForm] = useState(false);
  const [movementLoading, setMovementLoading] = useState(false);
  const [deadlineLoading, setDeadlineLoading] = useState(false);
  const [hearingLoading, setHearingLoading] = useState(false);
  const [showDocForm, setShowDocForm] = useState(false);
  const [docLoading, setDocLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [movementForm, setMovementForm] = useState<MovementForm>({
    data: '',
    descricao: '',
  });
  const [deadlineForm, setDeadlineForm] = useState<DeadlineForm>({
    descricao: '',
    dataPrazo: '',
    responsavelId: '',
  });
  const [hearingForm, setHearingForm] = useState<HearingForm>({
    tipo: '',
    dataHora: '',
    local: '',
    linkVirtual: '',
  });
  const [docForm, setDocForm] = useState<DocumentForm>({
    nome: '',
    tipo: '',
  });
  const [accessLink, setAccessLink] = useState<ProcessAccessLink | null>(null);
  const [accessLinkUrl, setAccessLinkUrl] = useState('');
  const [hasCpfForValidation, setHasCpfForValidation] = useState(false);
  const [validationHint, setValidationHint] = useState<string | null>(null);
  const [linkLoading, setLinkLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    loadProcess();
    loadAccessLink();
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

  async function loadAccessLink() {
    if (!id) return;

    setLinkLoading(true);
    try {
      const response = await api.get(`/api/processes/${id}/access-link`);
      setAccessLink(response.data.accessLink);
      setHasCpfForValidation(Boolean(response.data.hasCpfCnpjForValidation));
      setValidationHint(response.data.validationHint || null);
      setAccessLinkUrl('');
    } catch (error) {
      console.error('Erro ao carregar link de acesso do cliente:', error);
    } finally {
      setLinkLoading(false);
    }
  }

  async function handleGenerateAccessLink() {
    if (!id) return;

    setLinkLoading(true);
    try {
      const response = await api.post(`/api/processes/${id}/access-link`, { expiresInDays: 30 });
      setAccessLink(response.data.accessLink);
      setAccessLinkUrl(response.data.accessLink?.url || '');
      setHasCpfForValidation(true);
      alert('Link de consulta do cliente gerado com sucesso');
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao gerar link de consulta do cliente'));
    } finally {
      setLinkLoading(false);
    }
  }

  async function handleRevokeAccessLink() {
    if (!id || !accessLink) return;
    if (!confirm('Deseja revogar o link atual de consulta do cliente?')) return;

    setLinkLoading(true);
    try {
      const response = await api.delete(`/api/processes/${id}/access-link`);
      setAccessLink(response.data.accessLink);
      setAccessLinkUrl('');
      alert('Link revogado com sucesso');
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao revogar link de consulta'));
    } finally {
      setLinkLoading(false);
    }
  }

  async function handleCopyAccessLink() {
    if (!accessLinkUrl.trim()) {
      alert('Gere ou regenere um link para copiar');
      return;
    }

    try {
      await navigator.clipboard.writeText(accessLinkUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      alert('Nao foi possivel copiar o link');
    }
  }

  async function handleAddMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!movementForm.data || !movementForm.descricao.trim()) return;

    setMovementLoading(true);
    try {
      await api.post(`/api/processes/${id}/movements`, {
        data: movementForm.data,
        descricao: movementForm.descricao.trim(),
      });

      setMovementForm({ data: '', descricao: '' });
      setShowMovementForm(false);
      loadProcess();
    } catch (error) {
      console.error('Erro ao adicionar andamento:', error);
      alert(getApiErrorMessage(error, 'Erro ao adicionar andamento'));
    } finally {
      setMovementLoading(false);
    }
  }

  async function handleAddDeadline(e: React.FormEvent) {
    e.preventDefault();
    if (!deadlineForm.descricao.trim() || !deadlineForm.dataPrazo) return;

    setDeadlineLoading(true);
    try {
      await api.post(`/api/processes/${id}/deadlines`, {
        descricao: deadlineForm.descricao.trim(),
        dataPrazo: deadlineForm.dataPrazo,
        responsavelId: deadlineForm.responsavelId || undefined,
      });

      setDeadlineForm({ descricao: '', dataPrazo: '', responsavelId: '' });
      setShowDeadlineForm(false);
      loadProcess();
    } catch (error) {
      console.error('Erro ao cadastrar prazo:', error);
      alert(getApiErrorMessage(error, 'Erro ao cadastrar prazo'));
    } finally {
      setDeadlineLoading(false);
    }
  }

  async function handleAddHearing(e: React.FormEvent) {
    e.preventDefault();
    if (!hearingForm.dataHora) return;

    setHearingLoading(true);
    try {
      await api.post(`/api/processes/${id}/hearings`, {
        tipo: hearingForm.tipo || undefined,
        dataHora: hearingForm.dataHora,
        local: hearingForm.local || undefined,
        linkVirtual: hearingForm.linkVirtual || undefined,
      });

      setHearingForm({ tipo: '', dataHora: '', local: '', linkVirtual: '' });
      setShowHearingForm(false);
      loadProcess();
    } catch (error) {
      console.error('Erro ao agendar audiência:', error);
      alert(getApiErrorMessage(error, 'Erro ao agendar audiência'));
    } finally {
      setHearingLoading(false);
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

  const responsibleOptions = [process.assigned, process.creator]
    .filter((user): user is { id: string; nome: string } => Boolean(user))
    .filter((user, index, arr) => arr.findIndex((item) => item.id === user.id) === index);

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

        <div className="info-card access-link-card">
          <h3>Acesso do Cliente</h3>
          <div className="access-link-status">
            <span className={`badge ${accessLink?.isActive ? 'badge-green' : 'badge-gray'}`}>
              {accessLink?.isActive ? 'Link ativo' : 'Sem link ativo'}
            </span>
            <span className="access-link-note">
              Validacao por CPF/CNPJ parcial ({validationHint ? `final ${validationHint}` : '4 ultimos digitos'})
            </span>
          </div>

          {!hasCpfForValidation ? (
            <p className="error-message">
              Para liberar o link de consulta, cadastre no cliente um CPF/CNPJ com pelo menos 4 digitos.
            </p>
          ) : null}

          {accessLink ? (
            <div className="access-link-meta">
              <span>Expira em: {new Date(accessLink.expiresAt).toLocaleString('pt-BR')}</span>
              <span>
                Ultimo acesso:{' '}
                {accessLink.lastAccessAt ? new Date(accessLink.lastAccessAt).toLocaleString('pt-BR') : 'Ainda sem acesso'}
              </span>
            </div>
          ) : null}

          <div className="access-link-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={handleGenerateAccessLink}
              disabled={linkLoading || !hasCpfForValidation}
            >
              <Link2 size={16} />
              {accessLink ? 'Regenerar link' : 'Gerar link'}
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={handleCopyAccessLink}
              disabled={linkLoading || !accessLinkUrl}
            >
              <Copy size={16} />
              {copiedLink ? 'Copiado' : 'Copiar link'}
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={handleRevokeAccessLink}
              disabled={linkLoading || !accessLink || !accessLink.isActive}
            >
              Revogar
            </button>
          </div>

          <input
            className="access-link-input"
            type="text"
            readOnly
            value={accessLinkUrl || 'Ao gerar/regenerar, o link aparece aqui para envio ao cliente'}
          />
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
            <div className="tab-header">
              <button
                className="btn-add-document"
                onClick={() => setShowMovementForm(!showMovementForm)}
              >
                <Plus size={18} />
                <span>{showMovementForm ? 'Cancelar' : 'Novo Andamento'}</span>
              </button>
            </div>

            {showMovementForm && (
              <form className="entry-form" onSubmit={handleAddMovement}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Data do andamento *</label>
                    <input
                      type="date"
                      value={movementForm.data}
                      onChange={(e) => setMovementForm({ ...movementForm, data: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label>Descrição *</label>
                  <textarea
                    value={movementForm.descricao}
                    onChange={(e) => setMovementForm({ ...movementForm, descricao: e.target.value })}
                    placeholder="Descreva o andamento processual"
                    rows={4}
                    required
                  />
                </div>
                <button type="submit" className="btn-primary" disabled={movementLoading}>
                  {movementLoading ? 'Salvando...' : 'Salvar Andamento'}
                </button>
              </form>
            )}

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
            <div className="tab-header">
              <button
                className="btn-add-document"
                onClick={() => setShowDeadlineForm(!showDeadlineForm)}
              >
                <Plus size={18} />
                <span>{showDeadlineForm ? 'Cancelar' : 'Novo Prazo'}</span>
              </button>
            </div>

            {showDeadlineForm && (
              <form className="entry-form" onSubmit={handleAddDeadline}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Descrição *</label>
                    <input
                      type="text"
                      value={deadlineForm.descricao}
                      onChange={(e) => setDeadlineForm({ ...deadlineForm, descricao: e.target.value })}
                      placeholder="Ex: Prazo para contestação"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Data do prazo *</label>
                    <input
                      type="date"
                      value={deadlineForm.dataPrazo}
                      onChange={(e) => setDeadlineForm({ ...deadlineForm, dataPrazo: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label>Responsável</label>
                  <select
                    value={deadlineForm.responsavelId}
                    onChange={(e) => setDeadlineForm({ ...deadlineForm, responsavelId: e.target.value })}
                  >
                    <option value="">Sem responsável definido</option>
                    {responsibleOptions.map((user) => (
                      <option key={user.id} value={user.id}>{user.nome}</option>
                    ))}
                  </select>
                </div>
                <button type="submit" className="btn-primary" disabled={deadlineLoading}>
                  {deadlineLoading ? 'Salvando...' : 'Salvar Prazo'}
                </button>
              </form>
            )}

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
            <div className="tab-header">
              <button
                className="btn-add-document"
                onClick={() => setShowHearingForm(!showHearingForm)}
              >
                <Plus size={18} />
                <span>{showHearingForm ? 'Cancelar' : 'Agendar Audiência'}</span>
              </button>
            </div>

            {showHearingForm && (
              <form className="entry-form" onSubmit={handleAddHearing}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Tipo</label>
                    <input
                      type="text"
                      value={hearingForm.tipo}
                      onChange={(e) => setHearingForm({ ...hearingForm, tipo: e.target.value })}
                      placeholder="Ex: Audiência de instrução"
                    />
                  </div>
                  <div className="form-group">
                    <label>Data e hora *</label>
                    <input
                      type="datetime-local"
                      value={hearingForm.dataHora}
                      onChange={(e) => setHearingForm({ ...hearingForm, dataHora: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Local</label>
                    <input
                      type="text"
                      value={hearingForm.local}
                      onChange={(e) => setHearingForm({ ...hearingForm, local: e.target.value })}
                      placeholder="Ex: Fórum central"
                    />
                  </div>
                  <div className="form-group">
                    <label>Link virtual</label>
                    <input
                      type="url"
                      value={hearingForm.linkVirtual}
                      onChange={(e) => setHearingForm({ ...hearingForm, linkVirtual: e.target.value })}
                      placeholder="https://..."
                    />
                  </div>
                </div>
                <button type="submit" className="btn-primary" disabled={hearingLoading}>
                  {hearingLoading ? 'Salvando...' : 'Salvar Audiência'}
                </button>
              </form>
            )}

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
