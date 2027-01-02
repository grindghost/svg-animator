/** Animated SVG → video file, frame by frame, in the browser. */
import { SvgPlayer } from './frames';
import { frameCount, videoSize } from './plan';

export interface VideoOptions {
  /** Pixels on the short side; the other follows the drawing's proportions. */
  short: number;
  seconds: number;
  fps: number;
  /** Video has no transparency: what shows behind the drawing. */
  background: string;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
}

export interface VideoResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
}

export const canEncodeVideo = () => typeof VideoEncoder !== 'undefined';

async function loadImage(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function renderVideo(svg: string, options: VideoOptions): Promise<VideoResult> {
  // Loaded on demand: only people who export a video download it.
  const lib = await import('./encoder');
  const player = new SvgPlayer(svg);
  try {
    return await encode(player, lib, options);
  } finally {
    player.dispose();
  }
}

async function encode(player: SvgPlayer, lib: typeof import('./encoder'), options: VideoOptions): Promise<VideoResult> {
  const { short, seconds, fps, background, signal, onProgress } = options;
  const { BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, Quality, WebMOutputFormat } = lib;
  const { width, height } = videoSize(player.size, short);
  const quality = new Quality('high');
  // H.264 in MP4 opens everywhere (slides, phones, social networks). WebM where the browser can't write it.
  const mp4 = await getFirstEncodableVideoCodec(['avc'], { width, height, quality });
  const codec = mp4 ?? (await getFirstEncodableVideoCodec(['vp9', 'vp8'], { width, height, quality }));
  if (!codec) throw new Error('This browser cannot write a video of this size. Try a smaller one, or a recent Chrome, Edge or Safari.');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false })!;

  const target = new BufferTarget();
  const output = new Output({ format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target });
  const source = new CanvasSource(canvas, { codec, quality });
  output.addVideoTrack(source, { frameRate: fps });

  try {
    await output.start();
    const frames = frameCount(seconds, fps);
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      player.seek(i / fps);
      const img = await loadImage(player.snapshot(width, height));
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      await source.add(i / fps, 1 / fps);
      onProgress((i + 1) / frames);
    }
    await output.finalize();
    signal.throwIfAborted();
  } catch (error) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel();
    throw error;
  }
  return { blob: new Blob([target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' }), extension: mp4 ? 'mp4' : 'webm' };
}
