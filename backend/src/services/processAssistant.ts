import { answerQuestionFromDocumentText } from './archiveAssistant';
import { normalizeSearchText } from '../utils/text';

interface ProcessMovement {
  data: Date;
  descricao: string;
}

interface ProcessDeadline {
  descricao: string;
  dataPrazo: Date;
  status: string;
}

interface ProcessHearing {
  tipo: string | null;
  dataHora: Date;
  local: string | null;
  linkVirtual: string | null;
  status: string;
}

interface ProcessDocument {
  nome: string;
  tipo: string | null;
  createdAt: Date;
}

interface ProcessClient {
  nome: string;
}

interface ProcessForAssistant {
  numeroCnj: string;
  vara: string | null;
  comarca: string | null;
  estado: string | null;
  tipoAcao: string | null;
  status: string;
  valorCausa: number | null;
  createdAt: Date;
  updatedAt: Date;
  client: ProcessClient | null;
  movements: ProcessMovement[];
  deadlines: ProcessDeadline[];
  hearings: ProcessHearing[];
  documents: ProcessDocument[];
}

interface ProcessInsight {
  type: 'PRAZO' | 'AUDIENCIA' | 'ANDAMENTO';
  dateLabel: string;
  status?: string;
  description: string;
  location?: string;
}

export interface ProcessAssistantAnswer {
  answer: string;
  grounded: boolean;
  citations: Array<{ chunkIndex: number; snippet: string }>;
  source: 'openai' | 'fallback';
  insight?: ProcessInsight;
}

function formatDate(date: Date) {
  return new Date(date).toLocaleDateString('pt-BR');
}

function formatDateTime(date: Date) {
  return new Date(date).toLocaleString('pt-BR');
}

function summarizeDirectlyFromProcess(process: ProcessForAssistant, question: string): ProcessAssistantAnswer | null {
  const normalizedQuestion = normalizeSearchText(question);
  const asksDeadline = normalizedQuestion.includes('prazo') || normalizedQuestion.includes('vencimento');
  const asksHearing = normalizedQuestion.includes('audiencia');
  const asksMovement = normalizedQuestion.includes('andamento') || normalizedQuestion.includes('moviment');

  if (asksDeadline) {
    const nextDeadline = process.deadlines
      .filter((item) => item.status === 'PENDENTE')
      .sort((a, b) => new Date(a.dataPrazo).getTime() - new Date(b.dataPrazo).getTime())[0]
      ?? process.deadlines
        .slice()
        .sort((a, b) => new Date(a.dataPrazo).getTime() - new Date(b.dataPrazo).getTime())[0];

    if (!nextDeadline) {
      return {
        answer: 'Nao ha prazos cadastrados neste processo no momento.',
        grounded: true,
        citations: [],
        source: 'fallback' as const,
        insight: {
          type: 'PRAZO' as const,
          dateLabel: '-',
          description: 'Sem prazos cadastrados',
        },
      };
    }

    return {
      answer: `O proximo prazo registrado e "${nextDeadline.descricao}", com data em ${formatDate(nextDeadline.dataPrazo)} e status ${nextDeadline.status}.`,
      grounded: true,
      citations: [
        {
          chunkIndex: 0,
          snippet: `[PRAZO] data=${formatDate(nextDeadline.dataPrazo)} status=${nextDeadline.status} descricao=${nextDeadline.descricao}`,
        },
      ],
      source: 'fallback' as const,
      insight: {
        type: 'PRAZO' as const,
        dateLabel: formatDate(nextDeadline.dataPrazo),
        status: nextDeadline.status,
        description: nextDeadline.descricao,
      },
    };
  }

  if (asksHearing) {
    const nextHearing = process.hearings
      .filter((item) => item.status === 'AGENDADA')
      .sort((a, b) => new Date(a.dataHora).getTime() - new Date(b.dataHora).getTime())[0]
      ?? process.hearings
        .slice()
        .sort((a, b) => new Date(a.dataHora).getTime() - new Date(b.dataHora).getTime())[0];

    if (!nextHearing) {
      return {
        answer: 'Nao ha audiencias cadastradas neste processo no momento.',
        grounded: true,
        citations: [],
        source: 'fallback' as const,
        insight: {
          type: 'AUDIENCIA' as const,
          dateLabel: '-',
          description: 'Sem audiencias cadastradas',
        },
      };
    }

    return {
      answer: `A proxima audiencia registrada esta em ${formatDateTime(nextHearing.dataHora)}, com status ${nextHearing.status}${nextHearing.local ? `, no local ${nextHearing.local}` : ''}.`,
      grounded: true,
      citations: [
        {
          chunkIndex: 0,
          snippet: `[AUDIENCIA] dataHora=${formatDateTime(nextHearing.dataHora)} status=${nextHearing.status} tipo=${nextHearing.tipo || 'Audiencia'} local=${nextHearing.local || 'Nao informado'}`,
        },
      ],
      source: 'fallback' as const,
      insight: {
        type: 'AUDIENCIA' as const,
        dateLabel: formatDateTime(nextHearing.dataHora),
        status: nextHearing.status,
        description: nextHearing.tipo || 'Audiencia',
        location: nextHearing.local || undefined,
      },
    };
  }

  if (asksMovement) {
    const lastMovement = process.movements
      .slice()
      .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime())[0];

    if (!lastMovement) {
      return {
        answer: 'Nao ha andamentos cadastrados neste processo no momento.',
        grounded: true,
        citations: [],
        source: 'fallback' as const,
        insight: {
          type: 'ANDAMENTO' as const,
          dateLabel: '-',
          description: 'Sem andamentos cadastrados',
        },
      };
    }

    return {
      answer: `O ultimo andamento registrado foi em ${formatDate(lastMovement.data)}: ${lastMovement.descricao}.`,
      grounded: true,
      citations: [
        {
          chunkIndex: 0,
          snippet: `[ANDAMENTO] data=${formatDate(lastMovement.data)} descricao=${lastMovement.descricao}`,
        },
      ],
      source: 'fallback' as const,
      insight: {
        type: 'ANDAMENTO' as const,
        dateLabel: formatDate(lastMovement.data),
        description: lastMovement.descricao,
      },
    };
  }

  return null;
}

function buildProcessContextText(process: ProcessForAssistant) {
  const lines: string[] = [];

  lines.push('ESCOPO DO ASSISTENTE');
  lines.push('Use apenas informacoes de ANDAMENTOS, PRAZOS e AUDIENCIAS deste processo.');
  lines.push('Se a pergunta nao estiver nesses itens, informe que nao consta nessas secoes.');
  lines.push('');

  lines.push('DADOS GERAIS DO PROCESSO');
  lines.push(`Numero CNJ: ${process.numeroCnj}`);
  lines.push(`Cliente: ${process.client?.nome || 'Nao informado'}`);
  lines.push(`Status: ${process.status}`);
  lines.push(`Tipo da acao: ${process.tipoAcao || 'Nao informado'}`);
  lines.push(`Vara: ${process.vara || 'Nao informado'}`);
  lines.push(`Comarca: ${process.comarca || 'Nao informado'}`);
  lines.push(`Estado: ${process.estado || 'Nao informado'}`);
  lines.push(`Valor da causa: ${process.valorCausa != null ? String(process.valorCausa) : 'Nao informado'}`);
  lines.push(`Criado em: ${formatDateTime(process.createdAt)}`);
  lines.push(`Atualizado em: ${formatDateTime(process.updatedAt)}`);
  lines.push('');

  lines.push('ANDAMENTOS (mais recentes primeiro)');
  if (process.movements.length === 0) {
    lines.push('Sem andamentos cadastrados.');
  } else {
    for (const movement of process.movements) {
      lines.push(`- [ANDAMENTO] data=${formatDate(movement.data)} descricao=${movement.descricao}`);
    }
  }
  lines.push('');

  lines.push('PRAZOS (ordenados por data)');
  if (process.deadlines.length === 0) {
    lines.push('Sem prazos cadastrados.');
  } else {
    for (const deadline of process.deadlines) {
      lines.push(`- [PRAZO] data=${formatDate(deadline.dataPrazo)} status=${deadline.status} descricao=${deadline.descricao}`);
    }
  }
  lines.push('');

  lines.push('AUDIENCIAS (ordenadas por data e hora)');
  if (process.hearings.length === 0) {
    lines.push('Sem audiencias cadastradas.');
  } else {
    for (const hearing of process.hearings) {
      lines.push(
        `- [AUDIENCIA] dataHora=${formatDateTime(hearing.dataHora)} status=${hearing.status} tipo=${hearing.tipo || 'Audiencia'} local=${hearing.local || 'Nao informado'} link=${hearing.linkVirtual || 'Nao informado'}`
      );
    }
  }

  return lines.join('\n').trim();
}

export async function answerQuestionFromProcess(process: ProcessForAssistant, question: string): Promise<ProcessAssistantAnswer> {
  const directAnswer = summarizeDirectlyFromProcess(process, question);
  if (directAnswer) {
    return directAnswer;
  }

  const contextText = buildProcessContextText(process);
  const result = await answerQuestionFromDocumentText(contextText, question, {
    systemDirectives:
      'Priorize respostas baseadas em andamentos, prazos e audiencias. Sempre que possivel, informe data e status. Se o dado nao estiver nessas secoes, diga explicitamente que nao consta nelas.',
  });

  return {
    answer: result.answer,
    grounded: result.grounded,
    citations: result.citations,
    source: result.source,
    insight: undefined,
  } satisfies ProcessAssistantAnswer;
}
