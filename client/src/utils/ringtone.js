// A simple two-tone ring made with Web Audio, plus vibration where supported.
// Every part is optional: a phone without sound still shows the call screen.
export const createRingtone = () => {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  let context = null;
  let timer = null;
  try {
    context = AudioContextClass ? new AudioContextClass() : null;
  } catch (error) {
    console.warn('Ringtone unavailable', error.message);
  }

  const beep = (frequency, at) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.4);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.4);
  };

  const ring = () => {
    navigator.vibrate?.([500, 250, 500]);
    if (!context) return;
    [0, 0.45, 0.9, 1.35].forEach((offset, i) => beep(i % 2 ? 480 : 620, context.currentTime + offset));
  };

  return {
    start: () => {
      context?.resume?.();
      ring();
      timer = setInterval(ring, 2500);
    },
    stop: () => {
      clearInterval(timer);
      navigator.vibrate?.(0);
      if (context && context.state !== 'closed') context.close();
      context = null;
    }
  };
};
