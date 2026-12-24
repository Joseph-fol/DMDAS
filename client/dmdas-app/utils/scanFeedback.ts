let sharedAudioContext: AudioContext | null = null;
let scanAudioMuted = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;

  try {
    const AudioContextConstructor = window.AudioContext;
    if (typeof AudioContextConstructor !== 'function') return null;

    sharedAudioContext ??= new AudioContextConstructor();
    return sharedAudioContext;
  } catch {
    return null;
  }
}

function playTone(
  frequency: number,
  startDelay: number,
  duration: number,
  type: OscillatorType
): void {
  if (scanAudioMuted) return;

  try {
    const context = getAudioContext();
    if (!context) return;

    if (context.state === 'suspended') {
      void context.resume().catch(() => {});
    }

    const startsAt = context.currentTime + startDelay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startsAt);
    gain.gain.setValueAtTime(0.0001, startsAt);
    gain.gain.exponentialRampToValueAtTime(0.16, startsAt + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startsAt + duration);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startsAt);
    oscillator.stop(startsAt + duration);
  } catch {
    // Audio is optional; playback failures must not interrupt scanning.
  }
}

function vibrate(pattern: number | number[]): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;

  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Vibration is unsupported or blocked in some browsers.
  }
}

export function unlockScanAudio(): void {
  try {
    const context = getAudioContext();
    if (context?.state === 'suspended') {
      void context.resume().catch(() => {});
    }
  } catch {
    // Audio is optional; a rejected unlock must not prevent scanner startup.
  }
}

export function setScanAudioMuted(muted: boolean): void {
  scanAudioMuted = muted;
}

export function triggerSuccessFeedback(): void {
  playTone(880, 0, 0.12, 'sine');
  vibrate(100);
}

export function triggerErrorFeedback(): void {
  playTone(220, 0, 0.12, 'square');
  playTone(220, 0.2, 0.12, 'square');
  vibrate([150, 80, 150]);
}
