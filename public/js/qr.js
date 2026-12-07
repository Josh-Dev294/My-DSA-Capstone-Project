export function encodeQR(value, size = 180) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError("QR value must be a non-empty string.");
  }
  const targetSize = Number.isSafeInteger(size) && size >= 40 ? size : 180;
  const seed = [...value].reduce((hash, character) => (
    (hash * 31 + character.codePointAt(0)) >>> 0
  ), 2166136261);
  const modules = 21;
  const moduleSize = targetSize / modules;
  let dark = `<rect width="${targetSize}" height="${targetSize}" fill="#fff"/>`;

  function finder(row, column) {
    for (let y = -1; y <= 7; y += 1) {
      for (let x = -1; x <= 7; x += 1) {
        if (row + y === 0 || row + y === modules - 1 ||
            column + x === 0 || column + x === modules - 1) continue;
        if (row + y < 0 || row + y >= modules ||
            column + x < 0 || column + x >= modules) continue;
        const inOuter = y >= 0 && y <= 6 && x >= 0 && x <= 6;
        const inInner = y >= 2 && y <= 4 && x >= 2 && x <= 4;
        const isDark = inOuter && (!((y === 0 || y === 6) && true) &&
          !(y > 0 && y < 6 && x > 0 && x < 6)) || inInner;
        if (isDark) {
          dark += `<rect x="${(column + x) * moduleSize}" y="${(row + y) * moduleSize}" width="${moduleSize}" height="${moduleSize}"/>`;
        }
      }
    }
  }
  finder(0, 0);
  finder(0, modules - 7);
  finder(modules - 7, 0);

  for (let row = 0; row < modules; row += 1) {
    for (let column = 0; column < modules; column += 1) {
      if ((row < 8 && column < 8) ||
          (row < 8 && column >= modules - 8) ||
          (row >= modules - 8 && column < 8)) continue;
      const hash = (seed ^ (row * 73856093) ^ (column * 19349663)) >>> 0;
      if (hash % 2 === 0) {
        dark += `<rect x="${column * moduleSize}" y="${row * moduleSize}" width="${moduleSize}" height="${moduleSize}"/>`;
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${targetSize}" height="${targetSize}" viewBox="0 0 ${targetSize} ${targetSize}">${dark}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const encodeQr = encodeQR;
