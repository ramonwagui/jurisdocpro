import { useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { Send, ShieldCheck, MessageCircle } from 'lucide-react';
import publicApi from '../services/publicApi';
import { getApiErrorMessage } from '../services/error';
import './PublicProcessPortal.css';

interface PublicProcess {
  id: string;
  numeroCnj: string;
  status: string;
  tipoAcao: string | null;
  vara: string | null;
  comarca: string | null;
  estado: string | null;
  client: {
    nome: string;
  } | null;
  movements: Array<{ id: string; data: string; descricao: string }>;
  deadlines: Array<{ id: string; descricao: string; dataPrazo: string; status: string }>;
  hearings: Array<{ id: string; tipo: string | null; dataHora: string; local: string | null; status: string }>;
  documents: Array<{ id: string; nome: string; tipo: string | null; createdAt: string }>;
}

interface ValidateAccessResponse {
  accessToken: string;
}

interface LoadProcessResponse {
  process: PublicProcess;
}

interface AskResponse {
  answer: string;
  grounded: boolean;
  citations: Array<{ chunkIndex: number; snippet: string }>;
  source?: 'openai' | 'fallback';
  insight?: {
    type: 'PRAZO' | 'AUDIENCIA' | 'ANDAMENTO';
    dateLabel: string;
    status?: string;
    description: string;
    location?: string;
  };
}

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  citations?: Array<{ chunkIndex: number; snippet: string }>;
  insight?: AskResponse['insight'];
}

function getInsightLabel(type: 'PRAZO' | 'AUDIENCIA' | 'ANDAMENTO') {
  if (type === 'PRAZO') return 'Resumo de prazo';
  if (type === 'AUDIENCIA') return 'Resumo de audiencia';
  return 'Resumo de andamento';
}

export function PublicProcessPortal() {
  const { token } = useParams<{ token: string }>();
  const [cpfLast4, setCpfLast4] = useState('');
  const [processNumber, setProcessNumber] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [validating, setValidating] = useState(false);
  const [loadingProcess, setLoadingProcess] = useState(false);
  const [process, setProcess] = useState<PublicProcess | null>(null);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const canAsk = Boolean(process && accessToken && token);
  const timeline = useMemo(() => {
    if (!process) return [];

    return process.movements
      .slice(0, 10)
      .map((movement) => ({
        id: movement.id,
        date: new Date(movement.data).toLocaleDateString('pt-BR'),
        description: movement.descricao,
      }));
  }, [process]);

  async function loadProcessData(nextAccessToken: string) {
    if (!token) return;

    setLoadingProcess(true);
    try {
      const response = await publicApi.get<LoadProcessResponse>(`/api/public/process/${token}`, {
        headers: {
          Authorization: `Bearer ${nextAccessToken}`,
        },
      });
      setProcess(response.data.process);
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao carregar dados do processo'));
    } finally {
      setLoadingProcess(false);
    }
  }

  async function handleValidate(e: FormEvent) {
    e.preventDefault();
    if (!token || cpfLast4.length !== 4 || !processNumber.trim() || validating) return;

    setValidating(true);
    try {
      const response = await publicApi.post<ValidateAccessResponse>(`/api/public/process/${token}/validate`, {
        cpfLast4,
        processNumber: processNumber.trim(),
      });

      const nextAccessToken = response.data.accessToken;
      setAccessToken(nextAccessToken);
      await loadProcessData(nextAccessToken);
    } catch (error) {
      alert(getApiErrorMessage(error, 'Falha na validacao do acesso'));
    } finally {
      setValidating(false);
    }
  }

  async function handleAskQuestion(e: FormEvent) {
    e.preventDefault();
    if (!canAsk || !question.trim() || asking || !token) return;

    const userQuestion = question.trim();
    setQuestion('');
    setAsking(true);
    setMessages((prev) => [...prev, { role: 'user', text: userQuestion }]);

    try {
      const response = await publicApi.post<AskResponse>(
        `/api/public/process/${token}/chat`,
        { question: userQuestion },
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: response.data.answer,
          citations: response.data.citations,
          insight: response.data.insight,
        },
      ]);
    } catch (error) {
      alert(getApiErrorMessage(error, 'Erro ao consultar o assistente do processo'));
    } finally {
      setAsking(false);
    }
  }

  if (!token) {
    return <div className="public-process-page">Link de consulta invalido.</div>;
  }

  return (
    <div className="public-process-page">
      <div className="public-process-card">
        <h1>Consulta do Processo</h1>
        <p>Informe o numero do processo e os 4 ultimos digitos do CPF/CNPJ para acessar os dados e o chat.</p>

        <form onSubmit={handleValidate} className="public-process-auth-form">
          <label htmlFor="processNumber">Numero do processo</label>
          <input
            id="processNumber"
            type="text"
            value={processNumber}
            onChange={(e) => setProcessNumber(e.target.value)}
            placeholder="0000000-00.0000.0.00.0000"
            required
          />

          <label htmlFor="cpfLast4">4 ultimos digitos do CPF/CNPJ</label>
          <input
            id="cpfLast4"
            type="text"
            maxLength={4}
            inputMode="numeric"
            value={cpfLast4}
            onChange={(e) => setCpfLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="0000"
            required
          />

          <button type="submit" className="btn-primary" disabled={validating || cpfLast4.length !== 4 || !processNumber.trim()}>
            <ShieldCheck size={16} />
            {validating ? 'Validando...' : 'Validar acesso'}
          </button>
        </form>
      </div>

      {loadingProcess ? <div className="public-process-card">Carregando processo...</div> : null}

      {process ? (
        <>
          <div className="public-process-card process-resume-card">
            <h2>{process.numeroCnj}</h2>
            <div className="public-process-grid">
              <p><strong>Cliente:</strong> {process.client?.nome || '-'}</p>
              <p><strong>Status:</strong> {process.status}</p>
              <p><strong>Tipo da acao:</strong> {process.tipoAcao || '-'}</p>
              <p><strong>Vara:</strong> {process.vara || '-'}</p>
              <p><strong>Comarca:</strong> {process.comarca || '-'}</p>
              <p><strong>Estado:</strong> {process.estado || '-'}</p>
            </div>

            <h3>Ultimos andamentos</h3>
            {timeline.length === 0 ? (
              <p>Nenhum andamento registrado ate o momento.</p>
            ) : (
              <ul className="public-process-timeline">
                {timeline.map((item) => (
                  <li key={item.id}>
                    <strong>{item.date}</strong>
                    <span>{item.description}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="public-process-card process-chat-card">
            <div className="chat-title">
              <MessageCircle size={18} />
              <h3>Chat do processo</h3>
            </div>
            <p className="chat-note">As respostas usam apenas os dados deste processo.</p>

            <div className="public-chat-box">
              {messages.length === 0 ? (
                <p className="public-chat-empty">Faça perguntas como: "qual o proximo prazo?"</p>
              ) : (
                messages.map((message, index) => (
                  <div key={`${message.role}-${index}`} className={`public-chat-message ${message.role}`}>
                    <strong>{message.role === 'user' ? 'Voce' : 'Assistente'}</strong>
                    <p>{message.text}</p>
                    {message.role === 'assistant' && message.insight ? (
                      <div className="public-chat-insight-card">
                        <span className="badge badge-blue">{getInsightLabel(message.insight.type)}</span>
                        <p><strong>Data:</strong> {message.insight.dateLabel}</p>
                        <p><strong>Descricao:</strong> {message.insight.description}</p>
                        {message.insight.status ? <p><strong>Status:</strong> {message.insight.status}</p> : null}
                        {message.insight.location ? <p><strong>Local:</strong> {message.insight.location}</p> : null}
                      </div>
                    ) : null}
                    {message.role === 'assistant' && message.citations?.length ? (
                      <div className="public-chat-citations">
                        {message.citations.slice(0, 3).map((citation) => (
                          <small key={`${citation.chunkIndex}-${citation.snippet.slice(0, 20)}`}>
                            Trecho {citation.chunkIndex + 1}: {citation.snippet}
                          </small>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>

            <form className="public-chat-form" onSubmit={handleAskQuestion}>
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Pergunte algo sobre o processo"
                rows={3}
              />
              <button type="submit" className="btn-primary" disabled={asking || !question.trim() || !canAsk}>
                <Send size={15} />
                {asking ? 'Consultando...' : 'Perguntar'}
              </button>
            </form>
          </div>
        </>
      ) : null}
    </div>
  );
}
