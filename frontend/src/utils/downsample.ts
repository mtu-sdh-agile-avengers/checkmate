/** Largest-Triangle-Three-Buckets: keeps the visual shape of a line in `threshold` points. */
export function lttb<T extends { x: number; y: number }>(data: T[], threshold: number): T[] {
    if (threshold >= data.length || threshold < 3) return data;
    const sampled: T[] = [data[0]!];
    const every = (data.length - 2) / (threshold - 2);
    let a = 0;
    for (let i = 0; i < threshold - 2; i++) {
        const avgStart = Math.floor((i + 1) * every) + 1;
        const avgEnd = Math.min(Math.floor((i + 2) * every) + 1, data.length);
        let avgX = 0;
        let avgY = 0;
        for (let j = avgStart; j < avgEnd; j++) {
            avgX += data[j]!.x;
            avgY += data[j]!.y;
        }
        const n = Math.max(1, avgEnd - avgStart);
        avgX /= n;
        avgY /= n;
        const from = Math.floor(i * every) + 1;
        const to = Math.floor((i + 1) * every) + 1;
        const pa = data[a]!;
        let maxArea = -1;
        let next = from;
        for (let j = from; j < to; j++) {
            const p = data[j]!;
            const area = Math.abs((pa.x - avgX) * (p.y - pa.y) - (pa.x - p.x) * (avgY - pa.y));
            if (area > maxArea) {
                maxArea = area;
                next = j;
            }
        }
        sampled.push(data[next]!);
        a = next;
    }
    sampled.push(data[data.length - 1]!);
    return sampled;
}
