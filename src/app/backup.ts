import { readProgress, type Progress } from './progress.ts';

/**
 * 備份碼：RECOIL1-長度-檢查碼-內容。
 * 內容就是整份進度，所以之後多了金幣、圖鑑也不用改這裡；進度自己有版本號，舊的備份碼會跟著升級。
 * 長度用來分辨「少複製一段」，檢查碼用來分辨「有字被改掉」。
 */
const HEAD = 'RECOIL1';

function crc(text: string): string {
  let c = -1;
  for (let i = 0; i < text.length; i++) {
    c ^= text.charCodeAt(i);
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (~c >>> 0).toString(16).padStart(8, '0');
}

export function encodeBackup(p: Progress): string {
  const bytes = new TextEncoder().encode(JSON.stringify(p));
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  const body = btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${HEAD}-${body.length.toString(36)}-${crc(body)}-${body}`;
}

export type Decoded = { ok: true; progress: Progress } | { ok: false; error: string };
const fail = (error: string): Decoded => ({ ok: false, error });

/** 前後夾雜別的文字、被聊天軟體斷行都看得懂 */
export function decodeBackup(text: string): Decoded {
  const flat = text.replace(/[\s\u200b\u200c\u200d\ufeff]+/g, '');
  if (!flat) return fail('先把備份碼貼上來。');
  const start = flat.search(/RECOIL\d+-/);
  if (start < 0) return fail('這不是「後座力」的備份碼，開頭應該是 RECOIL1。');
  const m = /^RECOIL(\d+)-([0-9a-z]{1,6})-([0-9a-f]{8})-([\w-]+)/.exec(flat.slice(start));
  if (!m) return fail('備份碼不完整，後面少了一段。請重新複製一次。');
  if (m[1] !== '1') return fail('這個備份碼來自比較新的版本，請先更新遊戲再還原。');
  const size = parseInt(m[2]!, 36);
  const body = m[4]!.slice(0, size);
  if (body.length < size) return fail('備份碼不完整，後面少了一段。請重新複製一次。');
  const broken = '備份碼有幾個字不對，可能貼上時被改到了。請重新複製一次。';
  if (crc(body) !== m[3]) return fail(broken);
  try {
    const s = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    const { progress, status } = readProgress(new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0))));
    if (status === 'newer') return fail('這個備份碼來自比較新的版本，請先更新遊戲再還原。');
    return status === 'ok' ? { ok: true, progress } : fail(broken);
  } catch {
    return fail(broken);
  }
}
