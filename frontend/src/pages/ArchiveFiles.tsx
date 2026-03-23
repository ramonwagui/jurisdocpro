import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  Search,
  Upload,
  RefreshCcw,
  Trash2,
  Download,
  Eye,
  X,
  Copy,
  Clipboard,
  FileSearch,
  Filter,
  Send,
} from 'lucide-react';
import api from '../services/api';
import { getApiErrorMessage } from '../services/error';
import { useAuth } from '../contexts/AuthContext';
import './ArchiveFiles.css';

type IndexStatus = 'PENDING_INDEX' | 'INDEXED' | 'FAILED';

interface ArchiveFileItem {
  id: string;
  nome: string;
  nomeOriginal: string;
  extensao: string;
  tamanhoBytes: number;
  indexStatus: IndexStatus;
  indexError: string | null;
  urlArquivo: string;
  createdAt: string;
  updatedAt: string;
  uploader?: {
    id: string;
    nome: string;
  } | null;
  snippet?: string;
}

interface ArchiveResponse {
  data: ArchiveFileItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface ArchiveFileDetailResponse {
  archiveFile: ArchiveFileItem & {
    content?: {
      plainText: string;
    } | null;
  };
}

interface AskArchiveResponse {
  answer: string;
  grounded: boolean;
  citations: Array<{ chunkIndex: number; snippet: string }>;
  source?: 'openai' | 'fallback';
}

interface ArchiveChatMessage {
  role: 'user' | 'assistant';
  text: string;
  renderedText?: string;
  grounded?: boolean;
  citations?: Array<{ chunkIndex: number; snippet: string }>;
  source?: 'openai' | 'fallback';
}

const ASSISTANT_NAME = 'Lumen';

interface ArchiveFilterOptions {
  uploaders: Array<{ id: string; nome: string }>;
  extensions: string[];
  statuses: IndexStatus[];
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ArchiveFiles() {
  const { user } = useAuth();
  const canManageFiles = user?.cargo === 'ADMIN' || user?.cargo === 'SUPERVISOR';

  const [files, setFiles] = useState<ArchiveFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [filterOptions, setFilterOptions] = useState<ArchiveFilterOptions>({
    uploaders: [],
    extensions: ['.pdf', '.doc', '.docx'],
    statuses: ['PENDING_INDEX', 'INDEXED', 'FAILED'],
  });

  const [search, setSearch] = useState('');
  const [extensionFilter, setExtensionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [uploaderFilter, setUploaderFilter] = useState('');
  const [dateFromFilter, setDateFromFilter] = useState('');
  const [dateToFilter, setDateToFilter] = useState('');
  const [sizeMinMbFilter, setSizeMinMbFilter] = useState('');
  const [sizeMaxMbFilter, setSizeMaxMbFilter] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedArchiveFile, setSelectedArchiveFile] = useState<ArchiveFileDetailResponse['archiveFile'] | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedSnippetId, setCopiedSnippetId] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [chatMessages, setChatMessages] = useState<ArchiveChatMessage[]>([]);
  const chatBoxRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  function scrollChatToBottom(smooth = false) {
    if (!chatBoxRef.current) return;

    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({
        block: 'end',
        behavior: smooth ? 'smooth' : 'auto',
      });
    }

    chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
  }

  useEffect(() => {
    const typingIndex = chatMessages.findIndex((message) => {
      if (message.role !== 'assistant') return false;
      const rendered = message.renderedText ?? '';
      return rendered.length < message.text.length;
    });

    if (typingIndex < 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setChatMessages((prev) => {
        const target = prev[typingIndex];
        if (!target || target.role !== 'assistant') {
          return prev;
        }

        const current = target.renderedText ?? '';
        if (current.length >= target.text.length) {
          return prev;
        }

        const remaining = target.text.length - current.length;
        const step = Math.min(remaining, Math.max(2, Math.ceil(target.text.length / 120)));
        const nextText = target.text.slice(0, current.length + step);

        const updated = [...prev];
        updated[typingIndex] = {
          ...target,
          renderedText: nextText,
        };
        return updated;
      });
    }, 16);

    return () => {
      window.clearTimeout(timer);
    };
  }, [chatMessages]);

  useLayoutEffect(() => {
    scrollChatToBottom();
  }, [chatMessages]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      scrollChatToBottom(true);
    });

    const late = window.setTimeout(() => {
      scrollChatToBottom();
    }, 60);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(late);
    };
  }, [chatMessages, asking, detailOpen]);

  useEffect(() => {
    loadFilterOptions();
  }, []);

  useEffect(() => {
    setPagination((prev) => ({ ...prev, page: 1 }));
  }, [search, extensionFilter, statusFilter, uploaderFilter, dateFromFilter, dateToFilter, sizeMinMbFilter, sizeMaxMbFilter]);

  useEffect(() => {
    loadFiles();
  }, [
    search,
    extensionFilter,
    statusFilter,
    uploaderFilter,
    dateFromFilter,
    dateToFilter,
    sizeMinMbFilter,
    sizeMaxMbFilter,
    pagination.page,
  ]);

  async function loadFilterOptions() {
    try {
      const response = await api.get<ArchiveFilterOptions>('/api/archive/files/filters');
      setFilterOptions(response.data);
    } catch (error) {
      console.error('Erro ao carregar filtros do acervo', error);
    }
  }

  async function loadFiles() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.append('limit', String(pagination.limit));
      params.append('page', String(pagination.page));

      if (search.trim()) params.append('q', search.trim());
      if (extensionFilter) params.append('extensao', extensionFilter);
      if (statusFilter) params.append('indexStatus', statusFilter);
      if (uploaderFilter) params.append('uploadedBy', uploaderFilter);
      if (dateFromFilter) params.append('dateFrom', dateFromFilter);
      if (dateToFilter) params.append('dateTo', dateToFilter);
      if (sizeMinMbFilter) params.append('sizeMinMb', sizeMinMbFilter);
      if (sizeMaxMbFilter) params.append('sizeMaxMb', sizeMaxMbFilter);

      const response = await api.get<ArchiveResponse>(`/api/archive/files?${params.toString()}`);
      setFiles(response.data.data);
      setPagination(response.data.pagination);
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao carregar acervo'));
    } finally {
      setLoading(false);
    }
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault();

    if (!selectedFile) {
      alert('Selecione um arquivo para upload');
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();

      if (displayName.trim()) {
        formData.append('nome', displayName.trim());
      }

      formData.append('arquivo', selectedFile);

      await api.post('/api/archive/files/upload', formData);

      setSelectedFile(null);
      setDisplayName('');
      setPagination((prev) => ({ ...prev, page: 1 }));
      await loadFiles();
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao enviar arquivo para o acervo'));
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Deseja remover este arquivo do acervo?')) return;

    try {
      await api.delete(`/api/archive/files/${id}`);

      if (files.length === 1 && pagination.page > 1) {
        setPagination((prev) => ({ ...prev, page: prev.page - 1 }));
        return;
      }

      await loadFiles();
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao remover arquivo'));
    }
  }

  async function handleReindex(id: string) {
    setActionLoadingId(id);
    try {
      await api.post(`/api/archive/files/${id}/reindex`);
      await loadFiles();
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao reindexar arquivo'));
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleOpenDetail(id: string) {
    setDetailOpen(true);
    setDetailLoading(true);
    setSelectedArchiveFile(null);
    setCopiedText(false);
    setQuestion('');
    setChatMessages([]);

    try {
      const response = await api.get<ArchiveFileDetailResponse>(`/api/archive/files/${id}`);
      setSelectedArchiveFile(response.data.archiveFile);
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao carregar detalhes do arquivo'));
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleCopyExtractedText() {
    const text = selectedArchiveFile?.content?.plainText?.trim();

    if (!text) {
      alert('Este arquivo ainda nao possui texto indexado para copiar');
      return;
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      alert('Nao foi possivel copiar o texto extraido');
    }
  }

  async function handleAskAboutFile(e: FormEvent) {
    e.preventDefault();

    if (!selectedArchiveFile || !question.trim() || asking) {
      return;
    }

    const userQuestion = question.trim();
    setQuestion('');
    setAsking(true);
    setChatMessages((prev) => [...prev, { role: 'user', text: userQuestion, renderedText: userQuestion }]);

    try {
      const response = await api.post<AskArchiveResponse>(
        `/api/archive/files/${selectedArchiveFile.id}/ask`,
        { question: userQuestion }
      );

      setChatMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: response.data.answer,
          renderedText: '',
          grounded: response.data.grounded,
          citations: response.data.citations,
          source: response.data.source,
        },
      ]);
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao consultar assistente do arquivo'));
    } finally {
      setAsking(false);
    }
  }

  async function handleCopySnippet(file: ArchiveFileItem) {
    const snippet = file.snippet;

    if (!snippet?.trim()) {
      alert('Este arquivo nao possui trecho de busca para copiar');
      return;
    }

    try {
      const formattedSnippet = [
        `Arquivo: ${file.nome}`,
        `Data: ${new Date(file.createdAt).toLocaleString('pt-BR')}`,
        '',
        `Trecho encontrado: ${snippet}`,
      ].join('\n');

      await navigator.clipboard.writeText(formattedSnippet);
      setCopiedSnippetId(file.id);
      setTimeout(() => setCopiedSnippetId((current) => (current === file.id ? null : current)), 1800);
    } catch {
      alert('Nao foi possivel copiar o trecho encontrado');
    }
  }

  function getStatusLabel(status: IndexStatus) {
    if (status === 'INDEXED') return 'Indexado';
    if (status === 'PENDING_INDEX') return 'Indexando';
    return 'Falha';
  }

  function getStatusClass(status: IndexStatus) {
    if (status === 'INDEXED') return 'badge-green';
    if (status === 'PENDING_INDEX') return 'badge-yellow';
    return 'badge-red';
  }

  function renderIndexHistory(file: ArchiveFileDetailResponse['archiveFile']) {
    const events = [
      {
        label: 'Upload realizado',
        date: file.createdAt,
      },
    ];

    if (file.indexStatus === 'INDEXED') {
      events.push({ label: 'Indexacao concluida', date: file.updatedAt });
    }

    if (file.indexStatus === 'FAILED') {
      events.push({ label: `Falha de indexacao: ${file.indexError || 'erro desconhecido'}`, date: file.updatedAt });
    }

    return (
      <ul className="index-history-list">
        {events.map((event, index) => (
          <li key={`${event.label}-${index}`}>
            <strong>{event.label}</strong>
            <span>{new Date(event.date).toLocaleString('pt-BR')}</span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="archive-page">
      <div className="page-header">
        <h1 className="page-title">Acervo de Arquivos</h1>
      </div>

      <form className="archive-upload-card" onSubmit={handleUpload}>
        <div className="archive-upload-header">
          <Upload size={18} />
          <h2>Novo arquivo no acervo</h2>
        </div>

        <div className="archive-upload-grid">
          <div className="form-group">
            <label htmlFor="archive-nome">Nome de exibicao (opcional)</label>
            <input
              id="archive-nome"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ex.: Contrato social atualizado"
            />
          </div>

          <div className="form-group">
            <label htmlFor="archive-file">Arquivo</label>
            <input
              id="archive-file"
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              required
            />
            <small>Formatos aceitos: PDF, DOC e DOCX</small>
          </div>
        </div>

        <button type="submit" className="btn-primary" disabled={uploading}>
          <Upload size={16} />
          {uploading ? 'Enviando...' : 'Enviar para acervo'}
        </button>
      </form>

      <div className="archive-filters">
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Buscar por nome ou texto interno do arquivo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="filter-item">
          <Filter size={16} />
          <select value={extensionFilter} onChange={(e) => setExtensionFilter(e.target.value)}>
            <option value="">Todos os formatos</option>
            {filterOptions.extensions.map((extension) => (
              <option key={extension} value={extension.replace('.', '')}>
                {extension.replace('.', '').toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-item">
          <FileSearch size={16} />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Todos os status</option>
            {filterOptions.statuses.map((status) => (
              <option key={status} value={status}>
                {getStatusLabel(status)}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-item">
          <select value={uploaderFilter} onChange={(e) => setUploaderFilter(e.target.value)}>
            <option value="">Todos os uploaders</option>
            {filterOptions.uploaders.map((uploader) => (
              <option key={uploader.id} value={uploader.id}>
                {uploader.nome}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-item">
          <input
            type="date"
            value={dateFromFilter}
            onChange={(e) => setDateFromFilter(e.target.value)}
            title="Data inicial"
          />
        </div>

        <div className="filter-item">
          <input
            type="date"
            value={dateToFilter}
            onChange={(e) => setDateToFilter(e.target.value)}
            title="Data final"
          />
        </div>

        <div className="filter-item">
          <input
            type="number"
            min="0"
            step="1"
            placeholder="Min MB"
            value={sizeMinMbFilter}
            onChange={(e) => setSizeMinMbFilter(e.target.value)}
          />
        </div>

        <div className="filter-item">
          <input
            type="number"
            min="0"
            step="1"
            placeholder="Max MB"
            value={sizeMaxMbFilter}
            onChange={(e) => setSizeMaxMbFilter(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="loading">Carregando...</div>
      ) : files.length === 0 ? (
        <div className="empty-state">
          <FileSearch size={48} />
          <h3>Nenhum arquivo encontrado</h3>
          <p>Envie arquivos para o acervo ou ajuste os filtros de busca.</p>
        </div>
      ) : (
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Arquivo</th>
                <th>Formato</th>
                <th>Tamanho</th>
                <th>Uploader</th>
                <th>Status</th>
                <th>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {files.map((file) => (
                <tr key={file.id}>
                  <td>
                    <strong>{file.nome}</strong>
                    {file.snippet ? <p className="archive-snippet">{file.snippet}</p> : null}
                    {file.indexStatus === 'FAILED' && file.indexError ? (
                      <p className="archive-error">{file.indexError}</p>
                    ) : null}
                  </td>
                  <td>{file.extensao.replace('.', '').toUpperCase()}</td>
                  <td>{formatFileSize(file.tamanhoBytes)}</td>
                  <td>{file.uploader?.nome || '-'}</td>
                  <td>
                    <span className={`badge ${getStatusClass(file.indexStatus)}`}>
                      {getStatusLabel(file.indexStatus)}
                    </span>
                  </td>
                  <td>
                    <div className="actions">
                      <a
                        href={file.urlArquivo}
                        target="_blank"
                        rel="noreferrer"
                        className="action-btn view"
                        title="Abrir arquivo"
                      >
                        <Download size={16} />
                      </a>

                      <button
                        className="action-btn view"
                        onClick={() => handleOpenDetail(file.id)}
                        title="Detalhes"
                      >
                        <Eye size={16} />
                      </button>

                      <button
                        className="action-btn view"
                        onClick={() => handleCopySnippet(file)}
                        title="Copiar trecho com contexto"
                        disabled={!file.snippet}
                      >
                        {copiedSnippetId === file.id ? <Copy size={16} /> : <Clipboard size={16} />}
                      </button>

                      {canManageFiles ? (
                        <button
                          className="action-btn edit"
                          onClick={() => handleReindex(file.id)}
                          title="Reindexar"
                          disabled={actionLoadingId === file.id}
                        >
                          <RefreshCcw size={16} className={actionLoadingId === file.id ? 'spin' : ''} />
                        </button>
                      ) : null}

                      {canManageFiles ? (
                        <button
                          className="action-btn delete"
                          onClick={() => handleDelete(file.id)}
                          title="Excluir"
                        >
                          <Trash2 size={16} />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="archive-pagination">
            <span>
              Mostrando {files.length} de {pagination.total} arquivos
            </span>

            <div className="pagination-actions">
              <button
                type="button"
                className="btn-secondary"
                disabled={pagination.page <= 1}
                onClick={() => setPagination((prev) => ({ ...prev, page: prev.page - 1 }))}
              >
                Anterior
              </button>

              <span>
                Pagina {pagination.page} de {Math.max(1, pagination.totalPages)}
              </span>

              <button
                type="button"
                className="btn-secondary"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPagination((prev) => ({ ...prev, page: prev.page + 1 }))}
              >
                Proxima
              </button>
            </div>
          </div>
        </div>
      )}

      {detailOpen ? (
        <div className="archive-detail-backdrop" onClick={() => setDetailOpen(false)}>
          <div className="archive-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="archive-detail-header">
              <h2>Detalhes do arquivo</h2>
              <div className="archive-detail-header-actions">
                {selectedArchiveFile ? (
                  <a
                    href={selectedArchiveFile.urlArquivo}
                    target="_blank"
                    rel="noreferrer"
                    className="action-btn view"
                    title="Baixar arquivo"
                  >
                    <Download size={16} />
                  </a>
                ) : null}

                <button className="close-btn" onClick={() => setDetailOpen(false)}>
                  <X size={18} />
                </button>
              </div>
            </div>

            {detailLoading ? (
              <div className="loading">Carregando detalhes...</div>
            ) : selectedArchiveFile ? (
              <div className="archive-detail-content">
                <div className="archive-detail-meta">
                  <p><strong>Nome:</strong> {selectedArchiveFile.nome}</p>
                  <p><strong>Original:</strong> {selectedArchiveFile.nomeOriginal}</p>
                  <p><strong>Formato:</strong> {selectedArchiveFile.extensao.replace('.', '').toUpperCase()}</p>
                  <p><strong>Tamanho:</strong> {formatFileSize(selectedArchiveFile.tamanhoBytes)}</p>
                  <p><strong>Uploader:</strong> {selectedArchiveFile.uploader?.nome || '-'}</p>
                  <p>
                    <strong>Status:</strong>{' '}
                    <span className={`badge ${getStatusClass(selectedArchiveFile.indexStatus)}`}>
                      {getStatusLabel(selectedArchiveFile.indexStatus)}
                    </span>
                  </p>
                </div>

                <div className="archive-detail-section">
                  <h3>Historico de indexacao</h3>
                  {renderIndexHistory(selectedArchiveFile)}
                </div>

                <div className="archive-dual-pane">
                  <div className="archive-detail-section archive-document-panel">
                    <div className="archive-document-header">
                      <h3>Janela do documento</h3>
                      <a
                        href={selectedArchiveFile.urlArquivo}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-secondary"
                      >
                        <Download size={15} />
                        Abrir em nova aba
                      </a>
                    </div>

                    <div className="document-viewer-frame">
                      <iframe
                        src={selectedArchiveFile.urlArquivo}
                        title={`Documento ${selectedArchiveFile.nome}`}
                        loading="lazy"
                      />
                    </div>

                    <h4 className="archive-subtitle">Texto indexado</h4>
                    <div className="archive-preview-actions">
                      <button type="button" className="btn-secondary" onClick={handleCopyExtractedText}>
                        <Copy size={15} />
                        {copiedText ? 'Copiado' : 'Copiar texto extraido'}
                      </button>
                    </div>
                    <div className="archive-preview-box compact">
                      {selectedArchiveFile.content?.plainText?.trim()
                        ? selectedArchiveFile.content.plainText.slice(0, 2500)
                        : 'Sem texto indexado para este arquivo.'}
                    </div>
                  </div>

                  <div className="archive-detail-section archive-chat-panel">
                    <h3>{ASSISTANT_NAME} - Assistente do arquivo</h3>
                    <p className="archive-assistant-note">
                      As respostas sao baseadas apenas no conteudo deste arquivo, sem uso de referencias externas.
                    </p>

                    <div className="archive-chat-box" ref={chatBoxRef}>
                      {chatMessages.length === 0 ? (
                        <p className="archive-chat-empty">
                          Faça uma pergunta sobre este arquivo (ex.: "qual o objeto principal do contrato?").
                        </p>
                      ) : (
                        chatMessages.map((message, index) => (
                          <div key={`${message.role}-${index}`} className={`chat-message ${message.role}`}>
                            <strong>{message.role === 'user' ? 'Voce' : ASSISTANT_NAME}</strong>
                            {message.role === 'assistant' ? (
                              <small className="chat-source-label">
                                {message.source === 'openai' ? 'Resposta via OpenAI' : 'Resposta fallback local'}
                              </small>
                            ) : null}
                            <p
                              className={
                                message.role === 'assistant' && (message.renderedText ?? '').length < message.text.length
                                  ? 'typing-cursor'
                                  : ''
                              }
                            >
                              {message.role === 'assistant' ? (message.renderedText ?? '') : message.text}
                            </p>

                            {message.role === 'assistant' && (message.renderedText ?? '').length >= message.text.length && message.citations && message.citations.length > 0 ? (
                              <div className="chat-citations">
                                {message.citations.map((citation) => (
                                  <small key={`${citation.chunkIndex}-${citation.snippet.slice(0, 24)}`}>
                                    Trecho {citation.chunkIndex + 1}: {citation.snippet}
                                  </small>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        ))
                      )}

                      {asking ? (
                        <div className="chat-message assistant typing">
                          <strong>{ASSISTANT_NAME}</strong>
                          <small className="chat-source-label">Preparando resposta...</small>
                          <div className="typing-dots" aria-label="Assistente digitando">
                            <span></span>
                            <span></span>
                            <span></span>
                          </div>
                        </div>
                      ) : null}

                    </div>

                    <form className="archive-chat-form" onSubmit={handleAskAboutFile}>
                      <textarea
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="Pergunte algo relacionado ao conteudo deste arquivo"
                        rows={3}
                      />

                      <button type="submit" className="btn-primary" disabled={asking || !question.trim()}>
                        <Send size={15} />
                        {asking ? 'Consultando...' : 'Perguntar'}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
                      ) : null}

                      <div ref={chatEndRef} className="chat-end-anchor" />
                    </div>
        </div>
      ) : null}
    </div>
  );
}
