declare module 'markdown-it-mark'

declare module 'markdown-it-emoji' {
  import type MarkdownIt from 'markdown-it'
  type EmojiPlugin = (md: MarkdownIt, options?: Record<string, unknown>) => void
  export const bare: EmojiPlugin
  export const light: EmojiPlugin
  export const full: EmojiPlugin
}
