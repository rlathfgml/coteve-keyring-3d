// 고화질 MP4 내보내기 — 화면 녹화가 아니라 모든 프레임을 한 장씩 정확히 렌더해서 H.264로 압축 (Chrome WebCodecs)
import { Muxer, ArrayBufferTarget } from '../vendor/mp4-muxer.mjs';

async function pickCodec(width, height, fps, bitrate) {
  const candidates = ['avc1.640034', 'avc1.640033', 'avc1.640032', 'avc1.640028', 'avc1.4d0034', 'avc1.42003e'];
  for (const mode of ['quantizer', 'constant', 'variable']) {
    for (const codec of candidates) {
      const cfg = { codec, width, height, framerate: fps, bitrateMode: mode, latencyMode: 'quality', avc: { format: 'avc' } };
      if (mode !== 'quantizer') cfg.bitrate = bitrate;
      try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) { /* 다음 후보 */ }
    }
  }
  return null;
}

/** @param o { canvas, fps, duration, renderAt(t, frameIndex), onProgress, signal } */
export async function exportMp4(o) {
  if (!('VideoEncoder' in window)) throw new Error('이 브라우저는 영상 저장을 지원하지 않아요. 최신 Chrome에서 열어 주세요.');
  const { canvas, fps } = o;
  const width = canvas.width, height = canvas.height;
  const cfg = await pickCodec(width, height, fps, Math.round(width * height * fps * 0.35));
  if (!cfg) throw new Error(`이 컴퓨터에서는 ${width}×${height} 영상 압축을 지원하지 않아요.`);
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' });
  let error = null;
  const encoder = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => { error = e; } });
  encoder.configure(cfg);
  const frames = Math.round(o.duration * fps), frameUs = 1e6 / fps;
  for (let i = 0; i < frames; i++) {
    if (o.signal?.aborted) { encoder.close(); throw new DOMException('취소됨', 'AbortError'); }
    if (error) throw error;
    o.renderAt(i / fps, i);
    const frame = new VideoFrame(canvas, { timestamp: Math.round(i * frameUs), duration: Math.round(frameUs) });
    const opts = { keyFrame: i % (fps * 2) === 0 };
    if (cfg.bitrateMode === 'quantizer') opts.avc = { quantizer: 14 };
    encoder.encode(frame, opts);
    frame.close();
    while (encoder.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 2));
    if (i % 2 === 0) { o.onProgress?.(i / frames); await new Promise(r => setTimeout(r, 0)); }
  }
  await encoder.flush();
  if (error) throw error;
  encoder.close();
  muxer.finalize();
  o.onProgress?.(1);
  return new Blob([target.buffer], { type: 'video/mp4' });
}
