import { callFunction } from '../state/sync';
import { DEAD, speechGate } from './level';

const OPTIONS = { audioBitsPerSecond: 32_000 };
const TICK = 100;
/** 講完停這麼久就自動停 */
const STOP_AFTER = 5000;
/** 還沒開口前多等一下 */
const THINK = 10_000;
/** 停頓這麼久算一句，後面另外轉 */
const PAUSE = 700;
const RESEND = 1500;
const MAX_PART = 15_000;
/** 太短的聲音多半是碰撞聲 */
const MIN_VOICED = 3;

interface Mic {
  stream: MediaStream;
  /** 目前音量（dB）；瀏覽器不給讀時沒有 */
  level?: () => number;
  /** 開錄前就聽到聲音了 */
  alive?: boolean;
}

export const release = (stream: MediaStream) =>
  stream.getTracks().forEach((t) => t.stop());

function meter(ctx: AudioContext, stream: MediaStream): Mic['level'] {
  if (ctx.state !== 'running') return undefined;
  try {
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    source.connect(analyser);
    const wave = new Float32Array(analyser.fftSize);
    return () => {
      analyser.getFloatTimeDomainData(wave);
      const power = wave.reduce((sum, v) => sum + v * v, 0) / wave.length;
      return Math.max(-100, 10 * Math.log10(power));
    };
  } catch {
    // Firefox 的麥克風取樣率和 AudioContext 不同時會丟錯，照樣可以錄
    return undefined;
  }
}

async function open(ctx: AudioContext, audio: MediaTrackConstraints | true): Promise<Mic> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio });
  return { stream, level: meter(ctx, stream) };
}

async function firstAlive(mics: Mic[], within: number): Promise<Mic | undefined> {
  for (let waited = 0; ; waited += 50) {
    const mic = mics.find((m) => !m.level || m.level() > DEAD);
    if (mic || waited >= within) return mic;
    await new Promise((done) => setTimeout(done, 50));
  }
}

/** 瀏覽器選的麥克風完全沒聲音時，換到有聲音的那一支 */
export async function openMic(ctx: AudioContext): Promise<Mic> {
  const chosen = await open(ctx, true);
  if (await firstAlive([chosen], 500)) return { ...chosen, alive: true };
  const used = chosen.stream.getAudioTracks()[0].getSettings().deviceId;
  const devices = await navigator.mediaDevices.enumerateDevices();
  const opened = await Promise.allSettled(
    devices
      .filter(
        (d) =>
          d.kind === 'audioinput' &&
          !['', 'default', 'communications', used].includes(d.deviceId),
      )
      .map((d) => open(ctx, { deviceId: { exact: d.deviceId } })),
  );
  const mics = [chosen, ...opened.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))];
  const found = await firstAlive(mics, 800);
  const mic = found ?? chosen;
  for (const m of mics) if (m !== mic) release(m.stream);
  return { ...mic, alive: !!found };
}

/** 還沒錄完的檔案沒有長度，模型不收，解開後改成 WAV */
async function toWav(audio: Blob): Promise<Blob> {
  const rate = 16_000;
  const decoded = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
    await audio.arrayBuffer(),
  );
  const wave = decoded.getChannelData(0);
  const length = wave.length * 2;
  const view = new DataView(new ArrayBuffer(44 + length));
  const ascii = (at: number, s: string) =>
    [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, length, true);
  wave.forEach((v, i) =>
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true),
  );
  return new Blob([view], { type: 'audio/wav' });
}

function record(stream: MediaStream) {
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, OPTIONS);
  // Firefox 的 recorder.mimeType 是空的
  const audio = () => new Blob(chunks, { type: chunks[0]?.type });
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const stopped = new Promise<Blob>((done) => {
    recorder.onstop = () => done(audio());
  });
  recorder.start();
  return {
    /** 錄到現在為止，錄音不中斷 */
    soFar: () =>
      new Promise<Blob>((done) => {
        recorder.addEventListener('dataavailable', () => done(audio()), { once: true });
        recorder.requestData();
      }),
    stop: () => {
      // 麥克風中途被拔掉時已經自己停了
      if (recorder.state !== 'inactive') recorder.stop();
      return stopped;
    },
  };
}

export interface Listening {
  /** 整段錄音；完全沒聲音時是 null */
  stop: () => Promise<Blob | null>;
}

/** 錄整段，同時一句一句先轉成文字給使用者看 */
export function listen(
  { stream, level, alive }: Mic,
  onText: (text: string) => void,
  onQuiet: () => void,
): Listening {
  for (const track of stream.getTracks()) track.onended = onQuiet;
  const whole = record(stream);
  const texts: string[] = [];
  const applied: number[] = [];
  const pending = new AbortController();
  const speaking = speechGate();
  let part = record(stream);
  let index = 0;
  let voiced = 0;
  let busy = false;
  let sent = 0;
  let started = Date.now();
  let asked = started;
  let spoke = started;
  let spoken = false;

  const show = async (audio: Promise<Blob>, at: number) => {
    const order = ++sent;
    asked = Date.now();
    try {
      const { text } = await callFunction<{ text: string }>(
        'live',
        await toWav(await audio),
        pending.signal,
      );
      // 同一句先送的可能比較晚回來
      if (pending.signal.aborted || !text || order < (applied[at] ?? 0)) return;
      applied[at] = order;
      texts[at] = text;
      onText(texts.join(''));
    } catch {
      // 只是先給使用者看，停止後會用整段重轉
    }
  };
  const next = () => {
    const audio = part.stop();
    if (voiced >= MIN_VOICED) void show(audio, index++);
    part = record(stream);
    voiced = 0;
    started = asked = Date.now();
  };

  const timer =
    level &&
    setInterval(() => {
      const now = Date.now();
      const db = level();
      if (db > DEAD) alive = true;
      if (speaking(db)) {
        spoke = now;
        spoken = true;
        voiced++;
      }
      const quiet = now - spoke;
      if (quiet >= (spoken ? STOP_AFTER : alive ? THINK : 3000)) return onQuiet();
      const done = quiet >= PAUSE && (voiced >= MIN_VOICED || now - started > STOP_AFTER);
      if (done || now - started >= MAX_PART) next();
      else if (voiced >= MIN_VOICED && !busy && now - asked >= RESEND) {
        busy = true;
        void show(part.soFar(), index).finally(() => (busy = false));
      }
    }, TICK);

  return {
    stop: async () => {
      clearInterval(timer);
      pending.abort();
      const [audio] = await Promise.all([whole.stop(), part.stop()]);
      release(stream);
      return alive ? audio : null;
    },
  };
}
