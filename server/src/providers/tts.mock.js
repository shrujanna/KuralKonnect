// Mock TTS: no audio; the browser falls back to its own speechSynthesis for the same text.
export async function synthesize() { return null; }
