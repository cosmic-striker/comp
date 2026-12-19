/**
 * Plays a short notification sound using the Web Audio API.
 * No external audio file needed — generates a clean beep tone.
 */
let audioContext: AudioContext | null = null;

type WindowWithWebkitAudio = Window & typeof globalThis & {
  webkitAudioContext?: typeof AudioContext;
};

export function playNotificationSound() {
  try {
    if (typeof window === 'undefined') return;

    // Create or reuse AudioContext
    if (!audioContext) {
      const AudioContextCtor = window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
      if (!AudioContextCtor) return;
      audioContext = new AudioContextCtor();
    }

    // Resume context if suspended (browser autoplay policy)
    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }

    const now = audioContext.currentTime;

    // Create oscillator for the notification tone
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    // Two-tone notification sound (like a soft chime)
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, now); // A5
    oscillator.frequency.setValueAtTime(1100, now + 0.08); // C#6

    // Volume envelope — quick fade in, sustain, fade out
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(0.3, now + 0.02);
    gainNode.gain.setValueAtTime(0.3, now + 0.08);
    gainNode.gain.linearRampToValueAtTime(0.15, now + 0.1);
    gainNode.gain.linearRampToValueAtTime(0, now + 0.25);

    oscillator.start(now);
    oscillator.stop(now + 0.25);
  } catch {
    // Audio not available — silently ignore
  }
}
