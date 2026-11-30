// Small in-memory inverted index over the curated POI descriptions.
// No network / external search service: the index is rebuilt only when POIs change.

const norm = (s) => String(s ?? '')
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

export function tokenize(text) {
  const value = norm(text);
  return value ? value.split(' ').filter(Boolean) : [];
}

export function buildSearchIndex(pois) {
  const docs = new Map();
  const byToken = new Map();
  for (const poi of pois) {
    // Field weights keep a label hit above the same word buried in a description.
    const fields = [
      { weight: 4, tokens: tokenize(poi.label) },
      { weight: 3, tokens: (poi.keywords ?? []).flatMap(tokenize) },
      { weight: 2, tokens: [...tokenize(poi.category), ...tokenize(POI_CATEGORY_LABELS[poi.category] ?? '')] },
      { weight: 1, tokens: tokenize(poi.description) },
    ];
    docs.set(poi.id, { poi, fields });
    for (const token of new Set(fields.flatMap((f) => f.tokens))) {
      if (!byToken.has(token)) byToken.set(token, new Set());
      byToken.get(token).add(poi.id);
    }
  }
  return { docs, byToken };
}

// Only used to make "kitchen" findable when searching "cooking"; categories
// without a friendly label simply fall back to their key.
const POI_CATEGORY_LABELS = {
  access: 'access entry exit',
  living: 'living room lounge',
  kitchen: 'kitchen cooking',
  quiet: 'quiet calm',
  detail: 'detail close up',
};

function horizontalDistance(poi, origin) {
  if (!origin) return 0;
  return Math.hypot(poi.position.x - origin.x, poi.position.z - origin.z);
}

/**
 * Every query term must match some indexed token (exact > prefix > substring).
 * Empty queries return POIs ordered by distance from the player.
 */
export function searchPOIs(index, query, options = {}) {
  const { pois, origin = null, category = 'all', limit = 30 } = options;
  const terms = tokenize(query);
  let candidates;

  if (!terms.length) {
    candidates = pois.map((poi) => ({ poi, score: 0 }));
  } else {
    const ids = new Set();
    for (const term of terms) {
      const termIds = new Set();
      for (const [token, docIds] of index.byToken) {
        if (token === term || token.startsWith(term) || (term.length > 2 && token.includes(term))) {
          for (const id of docIds) termIds.add(id);
        }
      }
      if (!ids.size) {
        for (const id of termIds) ids.add(id);
      } else {
        for (const id of Array.from(ids)) if (!termIds.has(id)) ids.delete(id);
      }
    }
    candidates = Array.from(ids).map((id) => {
      const doc = index.docs.get(id);
      let score = 0;
      for (const term of terms) {
        let best = 0;
        for (const field of doc.fields) {
          for (const token of field.tokens) {
            let match = 0;
            if (token === term) match = 12;
            else if (token.startsWith(term)) match = 7;
            else if (term.length > 2 && token.includes(term)) match = 4;
            if (match) best = Math.max(best, match * field.weight);
          }
        }
        score += best;
      }
      return { poi: doc.poi, score };
    }).filter((item) => item.score > 0);
  }

  return candidates
    .filter(({ poi }) => category === 'all' || poi.category === category)
    .map((item) => ({ ...item, distance: horizontalDistance(item.poi, origin) }))
    .sort((a, b) => (b.score - a.score) || (a.distance - b.distance) || a.poi.label.localeCompare(b.poi.label))
    .slice(0, limit);
}
