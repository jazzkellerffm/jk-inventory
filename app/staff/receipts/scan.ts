// Run the line search on a small copy. Dimensions and coordinates below are in
// preview pixels until the final sampling pass, which uses the full photo.
type Point = { x: number; y: number };
type Line = { slope: number; offset: number; score: number };
type Pixels = Pick<ImageData, 'data' | 'width' | 'height'>;
export type Paper = {
  corners: [Point, Point, Point, Point];
  width: number;
  height: number;
  white: number;
};

function at(line: Line, t: number) {
  return line.offset + line.slope * t;
}

// Prefer a continuous step into a flat paper margin over a row of dark letters.
// Use absolute contrast so reflections can change polarity along the same edge.
function side(
  luma: Uint8Array,
  width: number,
  height: number,
  vertical: boolean,
  sign: number,
  rails?: [Line, Line],
  opposite?: Line,
) {
  const size = vertical ? width : height,
    length = vertical ? height : width;
  const step = sign * (vertical ? 1 : width);
  const positions = new Int32Array(size * length);
  let used = 0;
  const evidence = new Uint8Array(size * length);
  for (let t = 0; t < length; t++) {
    for (let p = 8; p < size - 8; p++) {
      if (rails && (t < at(rails[0], p) + 1 || t > at(rails[1], p) - 1)) continue;
      const i = vertical ? t * width + p : p * width + t;
      const inside = luma[i + 2 * step],
        outside = luma[i - 2 * step];
      const contrast = Math.abs(inside - outside);
      if (inside < 62 || contrast < 13) continue;
      const inner = luma[i + 5 * step],
        outer = luma[i - 5 * step];
      if (Math.abs(inside - inner) > 24 || (inner - outer) * Math.sign(inside - outside) < 12) continue;
      const far = luma[i - 8 * step];
      if (!rails && (inner - far) * Math.sign(inside - outside) < 8) continue;
      const stride = vertical ? width : 1;
      if (t >= 2 && t < length - 2) {
        const along = i + 3 * step;
        if (Math.abs(luma[along - 2 * stride] - luma[along + 2 * stride]) > 35) continue;
      }
      positions[used++] = t * size + p;
      const sharpness = Math.abs(luma[i + step] - luma[i - step]);
      evidence[t * size + p] = Math.min(42, contrast) + Math.min(42, sharpness);
    }
  }

  let best: Line = { slope: 0, offset: 0, score: 0 };
  const scores = new Uint16Array(size);
  // Vote only at edge pixels. Allow off-centre receipts and slopes up to 26°.
  for (let tilt = -48; tilt <= 48; tilt += 1) {
    const slope = tilt / 96;
    if (!used) break;
    scores.fill(0);
    for (let n = 0; n < used; n++) {
      const index = positions[n],
        t = (index / size) | 0;
      const p = index - t * size - Math.round(slope * (t - length / 2));
      if (p >= 0 && p < size) scores[p] += evidence[index];
    }
    for (let p = 1; p < size - 1; p++) {
      if ((sign > 0 ? p : size - p) > size * 0.69) continue;
      if (opposite && sign * (at(opposite, length / 2) - p) < size * 0.116) continue;
      const depth = (sign > 0 ? p : size - p) / size;
      const score = (scores[p] + 0.5 * (scores[p - 1] + scores[p + 1])) * (1 - (rails ? 1.2 : 0.78) * depth);
      if (score > best.score) best = { slope, offset: p - (slope * length) / 2, score };
    }
  }

  function support(from: number, to: number) {
    let count = 0,
      strength = 0;
    for (let t = Math.ceil(from); t < to; t++) {
      const i = t * size + Math.round(at(best, t));
      const value = Math.max(evidence[i - 1], evidence[i], evidence[i + 1]);
      if (value) count++;
      strength += value;
    }
    return count / (to - from) >= (rails ? 0.32 : 0.4) && strength / (to - from) >= (rails ? 17 : 22);
  }
  return { ...best, support };
}

function cross(v: Line, h: Line): Point {
  const x = (v.offset + v.slope * h.offset) / (1 - v.slope * h.slope);
  return { x, y: at(h, x) };
}

export function detectPaper({ data, width: w, height: h }: Pixels): Paper | undefined {
  if (Math.min(w, h) < 100 || Math.max(w, h) > 480) return;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (data[4 * i] * 3 + data[4 * i + 1] * 6 + data[4 * i + 2]) / 10;
  }
  let left = side(gray, w, h, true, 1),
    right = side(gray, w, h, true, -1);
  let top = side(gray, w, h, false, 1),
    bottom = side(gray, w, h, false, -1);
  // A sharp reflection can win both votes. Keep the stronger side and
  // search again for the other edge, requiring space for the paper.
  if ((left.score || right.score) && at(right, h / 2) - at(left, h / 2) < w * 0.116) {
    if (left.score < right.score) left = side(gray, w, h, true, 1, undefined, right);
    else right = side(gray, w, h, true, -1, undefined, left);
  }
  if ((top.score || bottom.score) && at(bottom, w / 2) - at(top, w / 2) < h * 0.116) {
    if (top.score < bottom.score) top = side(gray, w, h, false, 1, undefined, bottom);
    else bottom = side(gray, w, h, false, -1, undefined, top);
  }
  // A long thin till slip may cover only a fraction of a busy counter.
  // Search for its short edges inside the strip between the two long ones.
  const spanX = at(right, h / 2) - at(left, h / 2),
    spanY = at(bottom, w / 2) - at(top, w / 2);
  if (spanX > 0 && spanX < h * 0.48 && left.score + right.score > top.score + bottom.score) {
    top = side(gray, w, h, false, 1, [left, right]);
    bottom = side(gray, w, h, false, -1, [left, right]);
  } else if (spanY > 0 && spanY < w * 0.48 && top.score + bottom.score > left.score + right.score) {
    left = side(gray, w, h, true, 1, [top, bottom]);
    right = side(gray, w, h, true, -1, [top, bottom]);
  }
  const a = cross(left, top),
    b = cross(right, top),
    c = cross(right, bottom),
    d = cross(left, bottom);
  const corners: Paper['corners'] = [a, b, c, d];
  if (corners.some(({ x, y }) => x < 2 || x > w - 3 || y < 2 || y > h - 3)) return;
  const widths = [b.x - a.x, c.x - d.x],
    heights = [d.y - a.y, c.y - b.y];
  if (
    Math.min(...widths) < w * 0.116 ||
    Math.min(...heights) < h * 0.116 ||
    Math.min(...widths) * Math.min(...heights) < 0.068 * w * h ||
    Math.abs(left.slope - right.slope) > 0.25 ||
    Math.abs(top.slope - bottom.slope) > 0.25 ||
    Math.abs(left.slope + right.slope + top.slope + bottom.slope) > 0.6
  )
    return;
  if (
    !left.support(a.y, d.y) ||
    !right.support(b.y, c.y) ||
    !top.support(a.x, b.x) ||
    !bottom.support(d.x, c.x)
  )
    return;

  // Reject busy scenes, dark rectangles and frames with no printed detail.
  const values: number[] = [];
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (x > at(left, y) + 3 && x < at(right, y) - 3 && y > at(top, x) + 3 && y < at(bottom, x) - 3)
        values.push(gray[y * w + x]);
    }
  }
  values.sort((x, y) => x - y);
  const percentile = (q: number) => values[Math.floor(values.length * q)];
  const white = percentile(0.9);
  if (
    !values.length ||
    percentile(0.5) < 78 ||
    white - percentile(0.5) > 60 ||
    percentile(0.5) - percentile(0.012) < 24
  )
    return;
  return { corners, width: w, height: h, white };
}

// Inverse project a rectangle onto the four measured corners (homography).
// Keep a safety margin on all four sides, including the bottom barcode.
export function rectify(source: Pixels, paper: Paper) {
  const { width: w, height: h, data } = source;
  const [a, b, c, d] = paper.corners.map((p) => ({
    x: ((p.x + 0.5) * w) / paper.width - 0.5,
    y: ((p.y + 0.5) * h) / paper.height - 0.5,
  }));
  const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
  const width = Math.round(Math.max(distance(a, b), distance(c, d)));
  const height = Math.round(Math.max(distance(a, d), distance(b, c)));
  const pad = Math.ceil(Math.min(width, height) * 0.05);
  const outW = width + 2 * pad,
    outH = height + 2 * pad;
  if (outW * outH > 8_000_000) return;
  const bx = b.x - c.x,
    by = b.y - c.y,
    dx = d.x - c.x,
    dy = d.y - c.y;
  const ex = a.x - b.x + c.x - d.x,
    ey = a.y - b.y + c.y - d.y;
  const det = bx * dy - by * dx;
  if (Math.abs(det) < 1) return;
  const g = (ex * dy - ey * dx) / det,
    k = (bx * ey - by * ex) / det;
  const ux = b.x * (1 + g) - a.x,
    uy = b.y * (1 + g) - a.y;
  const vx = d.x * (1 + k) - a.x,
    vy = d.y * (1 + k) - a.y;
  const pixels = new Uint8ClampedArray(outW * outH * 4);
  // Gentle contrast lift in natural colour. Keep faint printing and highlights.
  const lift = Math.max(0, Math.min(0.48, (222 - paper.white) / 190));
  const tone = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) tone[i] = i + (lift * (i - 25) * (255 - i)) / 180;
  let dest = 0;
  for (let y = 0; y < outH; y++) {
    const v = (y - pad) / height;
    for (let x = 0; x < outW; x++) {
      const u = (x - pad) / width;
      const scale = 1 / (1 + g * u + k * v);
      const sx = Math.max(0, Math.min(w - 1.001, (a.x + u * ux + v * vx) * scale));
      const sy = Math.max(0, Math.min(h - 1.001, (a.y + u * uy + v * vy) * scale));
      const ix = Math.floor(sx),
        iy = Math.floor(sy);
      const fx = sx - ix,
        fy = sy - iy;
      const i = (iy * w + ix) * 4,
        j = i + w * 4;
      for (let channel = 0; channel < 3; channel++) {
        const p = i + channel,
          q = j + channel;
        const upper = data[p] + fx * (data[p + 4] - data[p]);
        const lower = data[q] + fx * (data[q + 4] - data[q]);
        pixels[dest++] = tone[Math.round(upper + fy * (lower - upper))];
      }
      pixels[dest++] = 255;
    }
  }
  return { data: pixels, width: outW, height: outH };
}
