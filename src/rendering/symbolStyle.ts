import type { SymbolId } from '../game/symbols'

export const symbolStyle = {
  L1: { label: 'Ice', color: 0x7eb6e0, src: '/symbols/snowflake.png?v=3' },
  L2: { label: 'Pine', color: 0x8fc9a3, src: '/symbols/pine.png?v=3' },
  L3: { label: 'Icicle', color: 0xb7d4e8, src: '/symbols/icicles.png?v=3' },
  L4: { label: 'Cone', color: 0xc4a574, src: '/symbols/pinecone.png?v=3' },
  H1: { label: 'Hare', color: 0xf4f1ea, src: '/symbols/hare.png?v=3' },
  H2: { label: 'Fox', color: 0xe07a3d, src: '/symbols/fox.png?v=3' },
  H3: { label: 'Owl', color: 0xd9e2ea, src: '/symbols/owl.png?v=3' },
  H4: { label: 'Bear', color: 0xf7f3ea, src: '/symbols/bear.png?v=3' },
  P1: { label: 'Reindeer', color: 0xf0c14a, src: '/symbols/reindeer.png?v=2' },
  S: { label: 'Aurora', color: 0x7d6bff, src: '/symbols/aurora.png?v=3' },
} satisfies Record<SymbolId, { label: string; color: number; src: string }>
