export function normalizeSearchText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSnippet(text: string, query: string, maxLength = 180) {
  const normalizedText = normalizeSearchText(text);
  const normalizedQuery = normalizeSearchText(query);

  if (!normalizedQuery) {
    return text.slice(0, maxLength);
  }

  const matchIndex = normalizedText.indexOf(normalizedQuery);
  if (matchIndex < 0) {
    return text.slice(0, maxLength);
  }

  const start = Math.max(0, matchIndex - 50);
  const end = Math.min(text.length, matchIndex + normalizedQuery.length + 80);
  const snippet = text.slice(start, end).trim();

  if (start > 0 && end < text.length) {
    return `...${snippet}...`;
  }

  if (start > 0) {
    return `...${snippet}`;
  }

  if (end < text.length) {
    return `${snippet}...`;
  }

  return snippet;
}
