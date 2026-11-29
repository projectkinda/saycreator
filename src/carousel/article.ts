// Round AT: the article before a word in a sentence the app writes ("it suits an expert tone"). No imports: the style pick (also used by thumbnails) reads it.
/**
 * Round AT: 'a' or 'an' before a word, by its first SOUND: 'an' before a vowel sound (an expert, an honest), 'a' before a consonant sound (a clear, a bold, a friendly, a useful, a one-off).
 */
export function articleFor(word: string): 'a' | 'an' {
  const w = word.trim().toLowerCase();
  if (/^(honest|honou?r|hour|heir)/.test(w)) return 'an';
  if (/^(u[bcdfgklnprstv][aeiou]|uni|use|usu|ure|eu|ewe|one|once)/.test(w)) return 'a';
  return /^[aeiou]/.test(w) ? 'an' : 'a';
}
