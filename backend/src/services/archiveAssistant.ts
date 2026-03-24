import { normalizeSearchText } from '../utils/text';
import { getEnv } from '../config/env';

interface ChunkMatch {
  chunk: string;
  score: number;
  chunkIndex: number;
}

interface ContextItem {
  label: string;
  chunkIndex: number;
  chunk: string;
  score: number;
}

interface AssistantAnswer {
  answer: string;
  grounded: boolean;
  citations: Array<{ chunkIndex: number; snippet: string }>;
  source: 'openai' | 'fallback';
}

interface AssistantOptions {
  systemDirectives?: string;
}

function splitIntoChunks(text: string, maxLength = 1000, overlap = 200) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < clean.length) {
    const end = Math.min(clean.length, cursor + maxLength);
    chunks.push(clean.slice(cursor, end));
    if (end >= clean.length) break;
    cursor = Math.max(0, end - overlap);
  }

  return chunks;
}

const STOP_TERMS = new Set([
  'qual', 'quais', 'quando', 'como', 'onde', 'porque', 'sobre', 'para', 'com', 'sem',
  'uma', 'um', 'uns', 'umas', 'dos', 'das', 'de', 'do', 'da', 'os', 'as', 'o', 'a',
  'no', 'na', 'nos', 'nas', 'que', 'se', 'ao', 'aos', 'e', 'ou', 'em', 'por', 'pela',
  'pelas', 'pelos', 'ser', 'esta', 'esse', 'essa', 'isso', 'tem', 'ha', 'foi', 'sao',
]);

function getQueryTerms(question: string) {
  return normalizeSearchText(question)
    .split(' ')
    .filter((term) => term.length >= 3 && !STOP_TERMS.has(term));
}

function countOccurrences(text: string, term: string) {
  if (!term) return 0;
  let count = 0;
  let index = 0;

  while (true) {
    const next = text.indexOf(term, index);
    if (next < 0) break;
    count += 1;
    index = next + term.length;
  }

  return count;
}

function scoreChunk(chunk: string, queryTerms: string[]) {
  if (queryTerms.length === 0) return 0;

  const normalizedChunk = normalizeSearchText(chunk);
  let score = 0;

  for (const term of queryTerms) {
    const occurrences = countOccurrences(normalizedChunk, term);
    if (occurrences > 0) {
      const base = term.length >= 6 ? 5 : 3;
      score += base + Math.min(occurrences - 1, 3);
    }
  }

  const normalizedQuestion = normalizeSearchText(queryTerms.join(' '));
  if (normalizedQuestion.length >= 12 && normalizedChunk.includes(normalizedQuestion)) {
    score += 12;
  }

  const density = score / Math.max(normalizedChunk.length, 1);
  score += density > 0.02 ? 5 : 0;

  return score;
}

function buildGroundedAnswer(matches: ChunkMatch[], question: string) {
  if (matches.length === 0 || matches[0].score === 0) {
    return {
      answer:
        'Nao encontrei informacao suficiente nesse arquivo para responder essa pergunta com seguranca.',
      grounded: false,
      citations: [] as Array<{ chunkIndex: number; snippet: string }>,
      source: 'fallback' as const,
    };
  }

  const top = matches.slice(0, 3);
  const summary = top
    .map((match) => match.chunk.slice(0, 260).trim())
    .filter(Boolean)
    .join(' ');

  return {
    answer: `Com base apenas no arquivo, encontrei os seguintes pontos relacionados a "${question}": ${summary}`,
    grounded: true,
    citations: top.map((match) => ({
      chunkIndex: match.chunkIndex,
      snippet: match.chunk.slice(0, 320).trim(),
    })),
    source: 'fallback' as const,
  };
}

function buildContext(matches: ChunkMatch[]) {
  const top = matches.slice(0, 6);

  const items: ContextItem[] = top.map((match, index) => ({
    label: `C${index + 1}`,
    chunkIndex: match.chunkIndex,
    chunk: match.chunk,
    score: match.score,
  }));

  const text = items
    .map((item) => `${item.label} (chunk ${item.chunkIndex + 1}, score ${item.score}): ${item.chunk}`)
    .join('\n\n');

  return { items, text };
}

function buildFallbackHumanizedAnswer(matches: ChunkMatch[], question: string): AssistantAnswer {
  if (matches.length === 0 || matches[0].score === 0) {
    return buildGroundedAnswer(matches, question);
  }

  const top = matches.slice(0, 3);
  const summary = top
    .map((match) => match.chunk.slice(0, 220).trim())
    .filter(Boolean)
    .join(' ');

  return {
    answer: `Pelo que consta no arquivo, a resposta para "${question}" e: ${summary}`,
    grounded: true,
    citations: top.map((match) => ({
      chunkIndex: match.chunkIndex,
      snippet: match.chunk.slice(0, 320).trim(),
    })),
    source: 'fallback' as const,
  };
}

function extractJsonObject(value: string) {
  const start = value.indexOf('{');
  const end = value.lastIndexOf('}');

  if (start < 0 || end < 0 || end <= start) {
    return null;
  }

  const jsonText = value.slice(start, end + 1);

  try {
    return JSON.parse(jsonText) as {
      answer?: string;
      grounded?: boolean;
      citation_labels?: string[];
    };
  } catch {
    return null;
  }
}

async function generateAnswerWithOpenAI(question: string, matches: ChunkMatch[], options?: AssistantOptions) {
  const env = getEnv();

  if (!env.openAiApiKey) {
    return null;
  }

  const context = buildContext(matches);

  const systemPrompt = [
    'Voce e um assistente juridico de leitura documental.',
    'Regras obrigatorias:',
    '1) Responda SOMENTE com base nos trechos fornecidos em CONTEXTO.',
    '2) Nao use conhecimento externo, internet, jurisprudencia ou memoria geral.',
    '3) Se a resposta nao estiver no contexto, diga claramente que nao consta no arquivo.',
    '4) Foque no ponto principal perguntado pelo usuario e responda com precisao.',
    '5) Selecione no maximo 3 trechos mais relevantes para sustentar a resposta.',
    '6) Retorne EXCLUSIVAMENTE JSON valido no formato: {"answer":"...","grounded":true|false,"citation_labels":["C1","C2"]}',
    '7) Nao retorne markdown, nao retorne texto fora do JSON.',
    options?.systemDirectives ? `8) Diretriz adicional: ${options.systemDirectives}` : null,
  ].filter(Boolean).join('\n');

  const userPrompt = [
    `PERGUNTA: ${question}`,
    '',
    'CONTEXTO DO ARQUIVO:',
    context.text,
  ].join('\n');

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openAiApiKey}`,
    },
    body: JSON.stringify({
      model: env.openAiModel,
      temperature: 0.1,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI request failed: ${response.status} - ${errorText}`);
  }

  const data = await response.json() as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    return null;
  }

  const parsed = extractJsonObject(content);
  if (!parsed?.answer || typeof parsed.answer !== 'string') {
    return null;
  }

  const usedLabels = Array.isArray(parsed.citation_labels)
    ? parsed.citation_labels.filter((label): label is string => typeof label === 'string')
    : [];

  const citedItems = context.items.filter((item) => usedLabels.includes(item.label)).slice(0, 3);

  const citations = (citedItems.length > 0 ? citedItems : context.items.slice(0, 2)).map((item) => ({
    chunkIndex: item.chunkIndex,
    snippet: item.chunk.slice(0, 320).trim(),
  }));

  return {
    answer: parsed.answer.trim(),
    grounded: typeof parsed.grounded === 'boolean' ? parsed.grounded : true,
    citations,
  };
}

export async function answerQuestionFromDocumentText(documentText: string, question: string, options?: AssistantOptions) {
  const chunks = splitIntoChunks(documentText);
  const queryTerms = getQueryTerms(question);

  const ranked = chunks
    .map((chunk, index) => ({
      chunk,
      score: scoreChunk(chunk, queryTerms),
      chunkIndex: index,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);

  if (ranked.length === 0 || ranked[0].score <= 1) {
    return buildGroundedAnswer(ranked, question);
  }

  try {
    const llmAnswer = await generateAnswerWithOpenAI(question, ranked, options);

    if (llmAnswer) {
      return {
        answer: llmAnswer.answer,
        grounded: llmAnswer.grounded,
        citations: llmAnswer.citations,
        source: 'openai' as const,
      };
    }
  } catch {
    return buildFallbackHumanizedAnswer(ranked, question);
  }

  return buildFallbackHumanizedAnswer(ranked, question);
}
