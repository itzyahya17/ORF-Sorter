import { leaves, treeDepth, type TreeNode } from "./tree.ts";

export type DrawOptions = {
  width: number;
  /** Phylogram: branch lengths to scale. Cladogram: tips lined up, only the branching order. */
  layout: "phylogram" | "cladogram";
  showSupport: boolean;
  showLengths: boolean;
  fontSize: number;
  colors: { ink: string; muted: string; line: string; accent: string; bg: string | null };
};

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** A tidy length for the scale bar: 1, 2 or 5 times a power of ten. */
function niceLength(max: number): number {
  const target = max / 5;
  if (target <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(target));
  for (const m of [1, 2, 5, 10]) if (m * p >= target) return m * p;
  return p * 10;
}

export function treeSvg(tree: TreeNode, o: DrawOptions): { svg: string; width: number; height: number } {
  const tips = leaves(tree);
  const row = Math.round(o.fontSize * 1.6);
  // Generous text widths, so names and numbers never run past the edge of the picture.
  const charW = o.fontSize * 0.62;
  const labelW = Math.max(...tips.map((t) => t.name.length)) * charW + 16;
  // Room on the left for support numbers next to the root.
  const left = 12 + (o.showSupport ? (o.fontSize - 2) * 0.62 * 3 + 6 : 0);
  const top = 14 + (o.showSupport ? 4 : 0);
  const width = Math.ceil(Math.max(o.width, left + 160 + labelW + 12));
  const plotW = Math.max(120, width - labelW - left - 12);
  const height = top + tips.length * row + 44;

  // Leaf order and depth (in edges) for the cladogram.
  const ys = new Map<TreeNode, number>();
  const xs = new Map<TreeNode, number>();
  let k = 0;
  const levels = (n: TreeNode): number => (n.children.length ? 1 + Math.max(...n.children.map(levels)) : 0);
  const maxLevel = levels(tree) || 1;
  const depth = treeDepth(tree) - tree.length || 1;
  const placeY = (n: TreeNode): number => {
    if (!n.children.length) {
      const y = top + k++ * row + row / 2;
      ys.set(n, y);
      return y;
    }
    const c = n.children.map(placeY);
    const y = (c[0] + c[c.length - 1]) / 2;
    ys.set(n, y);
    return y;
  };
  placeY(tree);
  const placeX = (n: TreeNode, x: number) => {
    xs.set(n, x);
    for (const c of n.children) {
      const nx = o.layout === "phylogram" ? x + (Math.max(0, c.length) / depth) * plotW : 0;
      placeX(c, nx);
    }
  };
  placeX(tree, left);
  if (o.layout === "cladogram") {
    const fix = (n: TreeNode): number => {
      if (!n.children.length) {
        xs.set(n, left + plotW);
        return maxLevel;
      }
      const lv = Math.min(...n.children.map(fix)) - 1;
      xs.set(n, left + (lv / maxLevel) * plotW);
      return lv;
    };
    fix(tree);
  }

  // The two branches under a two-way root are one split with one support value: label it once.
  const twin = tree.children.length === 2 ? tree.children.filter((c) => c.children.length)[1] : undefined;
  const lines: string[] = [];
  const labels: string[] = [];
  const draw = (n: TreeNode, parentX = -Infinity) => {
    const x = xs.get(n)!;
    const y = ys.get(n)!;
    if (n.children.length) {
      const cy = n.children.map((c) => ys.get(c)!);
      lines.push(`M${x.toFixed(1)} ${Math.min(...cy).toFixed(1)}V${Math.max(...cy).toFixed(1)}`);
      for (const c of n.children) {
        const cx = xs.get(c)!;
        const yy = ys.get(c)!;
        lines.push(`M${x.toFixed(1)} ${yy.toFixed(1)}H${cx.toFixed(1)}`);
        // Lengths go under the branch, support numbers above it, so they never sit on top of each other.
        if (o.showLengths && c.length > 0 && cx - x > 30) {
          labels.push(`<text x="${((x + cx) / 2).toFixed(1)}" y="${(yy + o.fontSize - 2).toFixed(1)}" font-size="${o.fontSize - 3}" fill="${o.colors.muted}" text-anchor="middle">${Number(c.length.toPrecision(2))}</text>`);
        }
        draw(c, x);
      }
      if (o.showSupport && n.support !== undefined && n !== tree && n !== twin) {
        // Above the branch, left of the node; on a branch too short for the number, right of the node.
        const textW = String(n.support).length * (o.fontSize - 2) * 0.62;
        const fits = x - parentX >= textW + 6;
        const tx = fits ? x - 3 : x + 4;
        // Right of the node, the number is centred between the two child branches.
        const ty = fits ? y - 3 : y + (o.fontSize - 2) * 0.35;
        labels.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="${o.fontSize - 2}" fill="${n.support >= 70 ? o.colors.accent : o.colors.muted}" text-anchor="${fits ? "end" : "start"}">${n.support}</text>`);
      }
    } else {
      labels.push(`<text x="${(x + 5).toFixed(1)}" y="${(y + o.fontSize * 0.35).toFixed(1)}" font-size="${o.fontSize}" fill="${o.colors.ink}"><title>${esc(n.name)}</title>${esc(n.name)}</text>`);
    }
  };
  draw(tree);
  if (tree.length > 0 && o.layout === "phylogram") lines.push(`M${(left - Math.min(left, 8)).toFixed(1)} ${ys.get(tree)!.toFixed(1)}H${left}`);

  let scale = "";
  if (o.layout === "phylogram") {
    const len = niceLength(depth);
    const w = (len / depth) * plotW;
    const y = top + tips.length * row + 18;
    scale = `<path d="M${left} ${y}H${(left + w).toFixed(1)}" stroke="${o.colors.ink}" stroke-width="1.5"/><text x="${(left + w + 6).toFixed(1)}" y="${y + 4}" font-size="${o.fontSize - 2}" fill="${o.colors.muted}">${len} changes per site</text>`;
  }
  const bg = o.colors.bg ? `<rect width="100%" height="100%" fill="${o.colors.bg}"/>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="system-ui, Segoe UI, Arial, sans-serif">${bg}<path d="${lines.join("")}" fill="none" stroke="${o.colors.line}" stroke-width="1.5" stroke-linecap="square"/>${labels.join("")}${scale}</svg>`;
  return { svg, width, height };
}

/** Draw the SVG on a canvas at 2x and return a PNG. Browser only. */
export async function svgToPng(svg: string, width: number, height: number, scale = 2): Promise<Blob> {
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not draw the picture."));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not make the PNG."))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
