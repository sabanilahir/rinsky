import { SnackMenuItem } from '../types/order';

export interface MatchResult {
  matchedItem: SnackMenuItem;
  isExact: boolean;
  cleanName: string;
}

const FALLBACK_STOPWORDS = new Set([
  'kue', 'isi', 'rasa', 'paket', 'box', 'dus', 'pcs', 'buah',
  'buat', 'dan', 'atau', 'yang', 'mini', 'jumbo', 'pedas', 'manis', 'asin'
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchSnackItem(
  rawInput: string,
  pricelist: SnackMenuItem[]
): { item: SnackMenuItem | null; detectedNote?: string } {
  let cleaned = rawInput.trim().toLowerCase();
  let detectedNote: string | undefined;

  // Extract common notes with word boundaries
  if (/\b(klo buat|kalau buat)\b/i.test(cleaned)) {
    detectedNote = 'klo buat';
    cleaned = cleaned.replace(/\b(klo buat|kalau buat)\b/gi, '').replace(/\s+/g, ' ').trim();
  }
  if (/\bmix\b/i.test(cleaned)) {
    detectedNote = (detectedNote ? detectedNote + ', ' : '') + 'mix';
  }
  if (/\bmilo\b/i.test(cleaned)) {
    detectedNote = (detectedNote ? detectedNote + ', ' : '') + 'milo';
  }

  if (!cleaned) {
    return { item: null, detectedNote };
  }

  // 1. Direct exact match against name or aliases
  for (const item of pricelist) {
    if (item.name.toLowerCase() === cleaned) {
      return { item, detectedNote };
    }
    for (const alias of item.aliases) {
      if (alias.toLowerCase() === cleaned) {
        return { item, detectedNote };
      }
    }
  }

  // 2. Best scored match across name and aliases (requires length >= 2)
  if (cleaned.length >= 2) {
    let bestItem: SnackMenuItem | null = null;
    let bestScore = -1;

    for (const item of pricelist) {
      const candidates = [item.name.toLowerCase(), ...item.aliases.map(a => a.toLowerCase())];
      for (const candidate of candidates) {
        if (candidate.length < 2) continue;

        let score = -1;
        const wordRegex = new RegExp(`\\b${escapeRegex(candidate)}\\b`);
        if (candidate.startsWith(cleaned)) {
          score = 1000 + cleaned.length;
        } else if (wordRegex.test(cleaned)) {
          score = 700 + candidate.length;
        } else if (cleaned.includes(candidate)) {
          score = 500 + candidate.length;
        } else if (cleaned.length >= 3 && candidate.includes(cleaned)) {
          score = 200 + cleaned.length;
        }

        if (score > bestScore) {
          bestScore = score;
          bestItem = item;
        }
      }
    }

    if (bestItem) {
      return { item: bestItem, detectedNote };
    }
  }

  // 3. Fallback: match by significant non-stopword tokens (>= 3 chars)
  const words = cleaned
    .split(/\s+/)
    .filter(w => w.length >= 3 && !FALLBACK_STOPWORDS.has(w));

  for (const word of words) {
    for (const item of pricelist) {
      const candidates = [item.name.toLowerCase(), ...item.aliases.map(a => a.toLowerCase())];
      for (const candidate of candidates) {
        if (candidate.includes(word)) {
          return { item, detectedNote };
        }
      }
    }
  }

  return { item: null, detectedNote };
}
