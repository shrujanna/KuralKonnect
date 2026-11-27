// Mock STT: browser audio can't be transcribed offline, so it reads as unclear (noise path).
// Typed text (the "type instead" box in the UI) bypasses STT entirely.
export async function transcribe({ audio } = {}) {
  return { text: '', lang: null, confidence: 0, mock: true, bytes: audio?.length || 0 };
}
