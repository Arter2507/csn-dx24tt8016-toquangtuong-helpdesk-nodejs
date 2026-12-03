const richMarker = '<!--kb-rich-v1-->';
const entities = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ['nbsp', ' ']]);

export function articleExcerpt(body, limit = 160) {
  const text = body.startsWith(richMarker) ? body
    .slice(richMarker.length)
    .replace(/<\/(?:p|h[2-4]|li|blockquote|pre)>|<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name) => entities.get(name))
    : body.replace(/^!\[[^\]]*\]\(image:[\da-f-]{36}\)\s*$/gim, '')
      .replace(/^(?:## |[-*] )/gm, '')
      .replace(/\*\*([^*]+)\*\*|\*([^*]+)\*/g, (_, bold, italic) => bold ?? italic);
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  return chars.length > limit ? chars.slice(0, limit - 1).join('').trimEnd() + '…' : chars.join('');
}
