export interface RankedCandidate {
  id: string;
  score: number;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Builds a user interest vector by averaging embeddings of recently watched videos
 * (weighted slightly higher for more recent items) and optionally blending the
 * currently watched video's embedding.
 */
export function buildUserQueryVector(
  historyVectors: number[][],
  currentVideoVector?: number[] | null
): number[] | null {
  const vectors: Array<{ vec: number[]; weight: number }> = [];
  if (currentVideoVector && currentVideoVector.length > 0) {
    vectors.push({ vec: currentVideoVector, weight: 1.5 });
  }
  historyVectors.forEach((vec, idx) => {
    if (vec.length > 0) {
      // Exponential recency decay: newest = 1.0, older decays gently
      vectors.push({ vec, weight: Math.pow(0.85, idx) });
    }
  });
  if (vectors.length === 0) return null;

  const dim = vectors[0].vec.length;
  const sum = new Array<number>(dim).fill(0);
  let totalWeight = 0;

  for (const { vec, weight } of vectors) {
    if (vec.length !== dim) continue;
    totalWeight += weight;
    for (let i = 0; i < dim; i++) {
      sum[i] += vec[i] * weight;
    }
  }
  if (totalWeight === 0) return null;
  return sum.map((v) => v / totalWeight);
}

/**
 * Recommends top-K similar videos while strictly excluding already-watched and
 * duplicate video IDs so viewers are never shown the same video repeatedly.
 */
export function rankRecommendations(
  queryVector: number[],
  catalog: Array<{ id: string; embedding: number[] }>,
  excludeIds: Set<string>,
  limit = 12
): RankedCandidate[] {
  const seen = new Set<string>(excludeIds);
  const scored: RankedCandidate[] = [];

  for (const item of catalog) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    scored.push({
      id: item.id,
      score: cosineSimilarity(queryVector, item.embedding),
    });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Reciprocal Rank Fusion (RRF) combining full-text rank list and semantic rank list.
 * k = 60 is the standard RRF constant.
 */
export function reciprocalRankFusion(
  ftsIds: string[],
  semanticIds: string[],
  k = 60
): RankedCandidate[] {
  const scores = new Map<string, number>();

  ftsIds.forEach((id, idx) => {
    scores.set(id, (scores.get(id) ?? 0) + 1 / (k + idx + 1));
  });
  semanticIds.forEach((id, idx) => {
    scores.set(id, (scores.get(id) ?? 0) + 1 / (k + idx + 1));
  });

  return Array.from(scores.entries())
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score);
}
