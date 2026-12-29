// Speaks every line of animals-cast.js beforehand: node animals-voice.mjs voices.json (needs ffmpeg)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { nodeEngine, wav, whole } from '../../../voice/tools/node-engine.mjs';
import { CAST, linesOf } from './animals-cast.js';

const engine = await nodeEngine(), out = {};
for (const c of CAST) out[c.id] = linesOf(c).map(({ text, feel }) => {
  const clip = whole(engine, text, c.voice, { emotion: feel, intensity: feel === 'relaxed' ? 0.4 : 0.8 });
  const mp3 = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-b:a', '64k', '-f', 'mp3', 'pipe:1'], { input: Buffer.from(wav(clip)) });
  return { audio: `data:audio/mpeg;base64,${mp3.toString('base64')}`, mouth: clip.mouth.map(([t, s, o]) => [+t.toFixed(3), s, +o.toFixed(2)]) };
});
writeFileSync(process.argv[2], JSON.stringify(out));
