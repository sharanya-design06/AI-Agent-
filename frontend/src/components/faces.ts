export const FACES: { score: 1 | 2 | 3 | 4 | 5; emoji: string; label: string }[] = [
  { score: 1, emoji: '😞', label: 'Very low' },
  { score: 2, emoji: '🙁', label: 'Low' },
  { score: 3, emoji: '😐', label: 'Okay' },
  { score: 4, emoji: '🙂', label: 'Good' },
  { score: 5, emoji: '😄', label: 'Great' },
]

export const FACE_EMOJI: Record<number, string> = Object.fromEntries(
  FACES.map((f) => [f.score, f.emoji]),
)
