import winningCrops from "./winning-figure-crops.json";

export function cropFigure(source, crop, alt, esc) {
  const key = [crop.x, crop.y, crop.width, crop.height].join(",");
  const image = winningCrops[source]?.[key];
  if (image) {
    const src = esc(import.meta.env.BASE_URL + image.src);
    return `<div class="study-figure"><div class="study-crop study-crop-file"><img src="${src}" width="${image.width}" height="${image.height}" alt="${esc(alt)}"></div><a class="study-crop-open" href="${src}" target="_blank" rel="noopener noreferrer">図を拡大</a></div>`;
  }
  return `<div class="study-crop" style="--crop-aspect:${crop.aspect};--src-scale:${10000 / crop.width}%;--src-left:${(-100 * crop.x) / crop.width}%;--src-top:${(-100 * crop.y) / crop.height}%"><img src="${esc(source)}" alt="${esc(alt)}"></div>`;
}
