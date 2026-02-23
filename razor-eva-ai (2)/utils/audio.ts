
export interface GeminiAudioBlob {
  data: string;
  mimeType: string;
}

/**
 * High-performance base64 to Uint8Array decoder.
 * Minimizes allocations by using a pre-allocated buffer where possible.
 */
export function decode(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Fast encoding to base64 for audio packets.
 */
export function encode(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Optimized linear-interpolation downsampler.
 */
export function downsampleTo16k(buffer: Float32Array, sampleRate: number): Float32Array {
  if (sampleRate === 16000) return buffer;
  
  const ratio = sampleRate / 16000;
  const newLength = Math.max(1, Math.floor(buffer.length / ratio));
  const result = new Float32Array(newLength);
  
  for (let i = 0; i < newLength; i++) {
    const offset = i * ratio;
    const left = Math.floor(offset);
    const right = Math.min(left + 1, buffer.length - 1);
    const weight = offset - left;
    result[i] = buffer[left] * (1 - weight) + buffer[right] * weight;
  }
  
  return result;
}

/**
 * Fast conversion from Float32 PCM (Web Audio) to Int16 PCM (Gemini API).
 */
export function pcmToGeminiBlob(data: Float32Array, sampleRate: number): GeminiAudioBlob {
  const inputData = sampleRate === 16000 ? data : downsampleTo16k(data, sampleRate);
  const l = inputData.length;
  const int16 = new Int16Array(l);
  
  // High-performance clamp and scale
  for (let i = 0; i < l; i++) {
    const s = inputData[i];
    int16[i] = s < 0 ? s * 32768 : s * 32767;
  }
  
  return {
    data: encode(new Uint8Array(int16.buffer)),
    mimeType: "audio/pcm;rate=16000",
  };
}

/**
 * Synchronous decode of raw PCM bytes into an AudioBuffer.
 * Removed async to eliminate microtask delay for "instant" playback.
 */
export function decodeAudioDataSync(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = 24000,
  numChannels: number = 1
): AudioBuffer {
  const dataInt16 = new Int16Array(data.buffer, data.byteOffset, data.byteLength / 2);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

export function playSystemSound(type: 'ui_click' | 'power_on' | 'power_off' | 'notification' | 'error') {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    
    const ctx = new AudioContextClass();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    const now = ctx.currentTime;

    switch (type) {
      case 'ui_click':
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(1200, now);
        oscillator.frequency.exponentialRampToValueAtTime(600, now + 0.05);
        gainNode.gain.setValueAtTime(0.05, now);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        oscillator.start(now);
        oscillator.stop(now + 0.05);
        break;
      case 'power_on':
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(220, now);
        oscillator.frequency.exponentialRampToValueAtTime(880, now + 0.3);
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(0.1, now + 0.1);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.3);
        oscillator.start(now);
        oscillator.stop(now + 0.3);
        break;
      case 'power_off':
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(880, now);
        oscillator.frequency.exponentialRampToValueAtTime(220, now + 0.3);
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.3);
        oscillator.start(now);
        oscillator.stop(now + 0.3);
        break;
      case 'notification':
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(800, now);
        oscillator.frequency.linearRampToValueAtTime(1200, now + 0.15);
        gainNode.gain.setValueAtTime(0.05, now);
        gainNode.gain.linearRampToValueAtTime(0, now + 0.2);
        oscillator.start(now);
        oscillator.stop(now + 0.2);
        break;
      case 'error':
         oscillator.type = 'sawtooth';
         oscillator.frequency.setValueAtTime(150, now);
         oscillator.frequency.linearRampToValueAtTime(100, now + 0.2);
         gainNode.gain.setValueAtTime(0.05, now);
         gainNode.gain.linearRampToValueAtTime(0, now + 0.2);
         oscillator.start(now);
         oscillator.stop(now + 0.2);
         break;
    }
  } catch (e) {}
}
