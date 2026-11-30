// Rules used while a student takes a test with both camera and microphone.
// The test is cancelled when the face is away OR when sound is heard for a
// sustained period; the system cannot identify who is speaking.
export const PROCTOR = Object.freeze({
  // A face missing for about half a second is enough; check often so the test
  // closes almost immediately instead of waiting several seconds.
  faceAwayMs: 500,
  voiceRms: 0.04,
  // About 1.4 seconds of continuous sound counts as "many voices".
  voiceSamples: 12,
  faceIntervalMs: 150,
  audioIntervalMs: 120
});

export function soundLevel(data) {
  if (!data || !data.length) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const value = (data[i] - 128) / 128;
    sum += value * value;
  }
  return Math.sqrt(sum / data.length);
}

export function shouldAutoCancel({ awayMs = 0, voiceHits = 0, detectorReady = false } = {}) {
  // Many voices/sustained sound is enough on its own. A missing face also
  // cancels, but only when the face detector is actually running.
  if (voiceHits >= PROCTOR.voiceSamples) return true;
  return detectorReady === true && awayMs >= PROCTOR.faceAwayMs;
}
