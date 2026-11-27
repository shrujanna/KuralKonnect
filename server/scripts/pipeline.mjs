// Run real providers on an audio file: STT -> NLU -> reply -> TTS, with latency. Needs keys in .env.
//   node --env-file=../.env scripts/pipeline.mjs path/to/clip.wav [lang-hint]
import fs from 'node:fs';
import { transcribe, llm, synthesize, providerStatus } from '../src/providers/index.js';
import { render } from '../src/agent/replies.js';

const [file] = process.argv.slice(2);
if (!file) { console.error('usage: pipeline.mjs <audio file>'); process.exit(1); }
console.log('providers', providerStatus());
const t0 = performance.now();
const stt = await transcribe({ audio: fs.readFileSync(file), mime: file.endsWith('.wav') ? 'audio/wav' : 'audio/webm' });
const t1 = performance.now();
console.log('STT', stt, `${Math.round(t1 - t0)} ms`);
const nlu = await llm.parseUtterance(stt.text, { mainLang: stt.lang || 'hi-IN' });
const t2 = performance.now();
console.log('NLU', JSON.stringify(nlu), `${Math.round(t2 - t1)} ms`);
const lang = stt.lang || 'hi-IN';
const speech = render(lang, 'inStockNoLoc', { product: 'Grey 3-seater sofa', price: 24000, stock: 2 }, 'speech');
const tts = await synthesize({ text: speech, lang });
console.log('TTS', tts ? `${tts.audioBase64.length} b64 chars` : 'none', `${Math.round(performance.now() - t2)} ms`, '| total', `${Math.round(performance.now() - t0)} ms`);
