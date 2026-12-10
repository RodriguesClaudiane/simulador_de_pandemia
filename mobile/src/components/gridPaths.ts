/**
 * Turns one simulation frame into one SVG path per epidemiological state.
 *
 * A full city frame has up to ~115k cells; drawn cell-by-cell it produced
 * ~60k sub-paths (~1 MB of path text) per grid at the epidemic peak, which is
 * far too much for react-native-svg to re-render during playback. Only the
 * zoomed window is drawn, and when it is wider than MAX_DISPLAY_CELLS each
 * displayed square groups a block×block patch of residents.
 */
export const MAX_DISPLAY_CELLS = 110;

/** Most visible state first: a block shows its most severe resident. */
const PRIORITY = [2, 1, 4, 3, 0]; // I, E, D, R, S
const RANK = PRIORITY.reduce<number[]>((rank, state, i) => { rank[state] = i; return rank; }, []);

export interface GridPaths { paths: string[]; cols: number; rows: number; block: number }

export function buildGridPaths(frame: Uint8Array, width: number, zoom: number, states = 5): GridPaths {
  const totalRows = Math.ceil(frame.length / width);
  const viewW = Math.max(1, Math.ceil(width / zoom));
  const viewH = Math.max(1, Math.ceil(totalRows / zoom));
  const x0 = Math.floor((width - viewW) / 2);
  const y0 = Math.floor((totalRows - viewH) / 2);
  const block = Math.max(1, Math.ceil(viewW / MAX_DISPLAY_CELLS));
  const cols = Math.ceil(viewW / block);
  const rows = Math.ceil(viewH / block);

  // 255 marks squares with no resident (the last row of the grid is partial).
  const cells = new Uint8Array(cols * rows).fill(255);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < cols; bx++) {
      let best = 255;
      for (let dy = 0; dy < block && best !== PRIORITY[0]; dy++) {
        const y = y0 + by * block + dy;
        if (y >= y0 + viewH) break;
        for (let dx = 0; dx < block; dx++) {
          const x = x0 + bx * block + dx;
          if (x >= x0 + viewW) break;
          const k = y * width + x;
          if (k >= frame.length) break;
          const state = frame[k];
          if (best === 255 || RANK[state] < RANK[best]) best = state;
          if (best === PRIORITY[0]) break;
        }
      }
      cells[by * cols + bx] = best;
    }
  }

  // Run-length encode each row into one path per state.
  const runs: string[][] = Array.from({ length: states }, () => []);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols;) {
      const state = cells[y * cols + x];
      let end = x + 1;
      while (end < cols && cells[y * cols + end] === state) end++;
      if (state !== 255) runs[state].push(`M${x} ${y}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  }
  return { paths: runs.map(p => p.join('')), cols, rows, block };
}
