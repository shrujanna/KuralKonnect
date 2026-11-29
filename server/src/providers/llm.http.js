// Raw JSON-mode completions for Gemini and Groq. Both return a parsed object.
import { config } from '../config.js';

function parseJSON(t) {
  const s = String(t || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  return JSON.parse(s);
}

export async function geminiJSON({ system, user }) {
  if (!config.keys.gemini) throw new Error('GEMINI_API_KEY missing');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.models.gemini}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'x-goog-api-key': config.keys.gemini, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      // Keep thinking to a minimum for latency. Gemini 2.x takes a budget; later models take a level and reject budget 0.
      generationConfig: { responseMimeType: 'application/json', temperature: 0.1, thinkingConfig: /gemini-2\./.test(config.models.gemini) ? { thinkingBudget: 0 } : { thinkingLevel: 'minimal' } },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  return parseJSON(j.candidates?.[0]?.content?.parts?.map((p) => p.text).join(''));
}

export async function groqJSON({ system, user }) {
  if (!config.keys.groq) throw new Error('GROQ_API_KEY missing');
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.keys.groq}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.models.groq,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  return parseJSON(j.choices?.[0]?.message?.content);
}
