self.onmessage = (event) => {
  const { id, edgesBuffer, associationsBuffer, fieldBuffer, edgeStride = 8, aggregation = 'mean', p05 = 0, p95 = 1 } = event.data;
  const edges = new Uint32Array(edgesBuffer);
  const associations = new Uint32Array(associationsBuffer);
  const field = new Float32Array(fieldBuffer);
  const edgeCount = Math.floor(edges.length / edgeStride);
  const values = new Float32Array(edgeCount);
  const scores = new Float32Array(edgeCount);
  const coverage = new Float32Array(edgeCount);
  const sampleCounts = new Uint32Array(edgeCount);
  values.fill(Number.NaN);
  scores.fill(Number.NaN);
  const span = p95 - p05 || 1;
  for (let edgeIndex = 0; edgeIndex < edgeCount; edgeIndex += 1) {
    const offset = edgeIndex * edgeStride;
    const start = edges[offset + 6];
    const count = edges[offset + 7];
    let weighted = 0;
    let validWeight = 0;
    let maximum = -Infinity;
    let validCount = 0;
    for (let index = start; index < start + count; index += 1) {
      const cellIndex = associations[index * 2];
      const weight = associations[index * 2 + 1] / 1000;
      const value = field[cellIndex];
      if (!Number.isFinite(value)) continue;
      weighted += value * weight;
      validWeight += weight;
      maximum = Math.max(maximum, value);
      validCount += 1;
    }
    if (!validCount) continue;
    const value = aggregation === 'maximum' ? maximum : weighted / (validWeight || 1);
    values[edgeIndex] = value;
    scores[edgeIndex] = Math.max(0, Math.min(1, (value - p05) / span));
    // Association weights are stored as integer thousandths. Independent
    // quantization can make a fully covered edge sum to 1.001, so keep the
    // public Dataset coverage contract bounded without changing the weighted
    // field value.
    coverage[edgeIndex] = Math.max(0, Math.min(1, validWeight));
    sampleCounts[edgeIndex] = validCount;
  }
  self.postMessage(
    { id, values: values.buffer, scores: scores.buffer, coverage: coverage.buffer, sampleCounts: sampleCounts.buffer },
    [values.buffer, scores.buffer, coverage.buffer, sampleCounts.buffer]
  );
};
