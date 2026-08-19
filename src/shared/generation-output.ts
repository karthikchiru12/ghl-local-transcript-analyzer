export function extractGeneratedText(output: unknown, prompt: string): string {
  const first = Array.isArray(output) ? output[0] : output
  if (typeof first === 'string') return first.startsWith(prompt) ? first.slice(prompt.length).trim() : first.trim()
  if (typeof first !== 'object' || first === null || !('generated_text' in first)) return ''
  const generated = (first as { generated_text: unknown }).generated_text
  if (typeof generated === 'string') return generated.startsWith(prompt) ? generated.slice(prompt.length).trim() : generated.trim()
  if (Array.isArray(generated)) {
    for (let index = generated.length - 1; index >= 0; index -= 1) {
      const message = generated[index]
      if (typeof message === 'object' && message !== null && 'content' in message && typeof message.content === 'string') {
        return message.content.trim()
      }
    }
  }
  return ''
}
