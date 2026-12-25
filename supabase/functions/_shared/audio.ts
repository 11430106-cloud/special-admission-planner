import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { UserError } from './error.ts';

const FORMATS: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
};

export async function readAudio(req: Request, maxBytes: number) {
  const audio = new Uint8Array(await req.arrayBuffer());
  if (!audio.length) throw new UserError('沒聽清楚，再說一次');
  const format = FORMATS[(req.headers.get('content-type') ?? '').split(';')[0]];
  if (!format) throw new UserError('這個瀏覽器的錄音格式不能用，請改用打字');
  if (audio.length > maxBytes) throw new UserError('錄音太長');
  return { data: encodeBase64(audio), format };
}
