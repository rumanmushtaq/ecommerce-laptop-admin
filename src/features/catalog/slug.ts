/**
 * Same rule the API uses when a slug is left empty: "Creative Pro 14″" → "creative-pro-14".
 * Accents are folded, anything that is not a letter or digit becomes a single dash.
 */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
}

/** Attribute key suggestion from its name: "Screen size" → "screen_size". */
export function keyify(text: string): string {
  const key = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[0-9_]+/, '')
  return key.slice(0, 40).replace(/_+$/g, '')
}
