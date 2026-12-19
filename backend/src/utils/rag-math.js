export function cosineSimilarity(vecA, vecB) {
    if (vecA.length !== vecB.length) {
        throw new Error("Vectors must have the same length");
    }

    // numerator: dot product
    let res = 0;
    for (let i = 0; i < vecA.length; i++) {
        res += vecA[i] * vecB[i];
    }

    // denominator: length of each vector
    const aSq = vecA.reduce((sum, val) => sum + val * val, 0);
    const bSq = vecB.reduce((sum, val) => sum + val * val, 0);
    const lengthA = Math.sqrt(aSq);
    const lengthB = Math.sqrt(bSq);

    if (lengthA === 0 || lengthB === 0) return 0;

    return res / (lengthA * lengthB);
}

export function reciprocalRankFusion(rankedLists, k = 60) {
    const scores = new Map(); // id -> { doc, score }

    // 1. Go through each judge's list
    for (const list of rankedLists) {
        // 2. Go through each item, with its position
        for (let index = 0; index < list.length; index++) {
            const doc = list[index];
            const key = String(doc._id);

            // 3. Add points: 1 / (k + rank), where rank = index + 1
            const old = scores.get(key)?.score ?? 0;
            scores.set(key, { doc, score: old + 1 / (k + index + 1) });
        }
    }

    // 4. Highest score first
    return Array.from(scores.values()).sort((a, b) => b.score - a.score);
}