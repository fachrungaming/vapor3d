/**
 * Indonesian Voice Command Intent Parser & Web Speech API wrapper (RC-05)
 */
export type VoiceAction =
  | { type: 'lighting'; mode: 'siang' | 'malam' }
  | { type: 'camera'; preset: 'mezanin' | 'lapangan' | 'juri' | 'drone' | 'danton' | 'backstage' }
  | { type: 'playback'; playing: boolean }
  | { type: 'toggleCollisions' }
  | { type: 'toggleGhost' }
  | { type: 'toggleTour' }
  | { type: 'unknown'; text: string };

export function parseVoiceCommand(raw: string): VoiceAction {
  const t = raw.toLowerCase().trim();
  if (t.includes('nyalakan lampu') || t.includes('lampu nyala') || t.includes('mode siang') || t.includes('terang')) {
    return { type: 'lighting', mode: 'siang' };
  }
  if (t.includes('matikan lampu') || t.includes('lampu mati') || t.includes('mode malam') || t.includes('gelap')) {
    return { type: 'lighting', mode: 'malam' };
  }
  if (t.includes('naik ke mezanin') || t.includes('mezanin') || t.includes('lantai 2') || t.includes('pantau')) {
    return { type: 'camera', preset: 'mezanin' };
  }
  if (t.includes('turun ke lapangan') || t.includes('lapangan') || t.includes('lantai 1')) {
    return { type: 'camera', preset: 'lapangan' };
  }
  if (t.includes('kamera juri') || t.includes('juri')) {
    return { type: 'camera', preset: 'juri' };
  }
  if (t.includes('kamera atas') || t.includes('drone') || t.includes('bird')) {
    return { type: 'camera', preset: 'drone' };
  }
  if (t.includes('danton')) {
    return { type: 'camera', preset: 'danton' };
  }
  if (t.includes('backstage') || t.includes('persiapan')) {
    return { type: 'camera', preset: 'backstage' };
  }
  if (t.includes('putar latihan') || t.includes('putar') || t.includes('mulai') || t.includes('play')) {
    return { type: 'playback', playing: true };
  }
  if (t.includes('jeda latihan') || t.includes('jeda') || t.includes('berhenti') || t.includes('pause')) {
    return { type: 'playback', playing: false };
  }
  if (t.includes('cek tabrakan') || t.includes('tabrakan') || t.includes('collision')) {
    return { type: 'toggleCollisions' };
  }
  if (t.includes('tampilkan ghost') || t.includes('ghost') || t.includes('bayangan')) {
    return { type: 'toggleGhost' };
  }
  if (t.includes('ajak saya keliling') || t.includes('keliling') || t.includes('tur')) {
    return { type: 'toggleTour' };
  }
  return { type: 'unknown', text: raw };
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function createSpeechRecognition(
  onTranscript: (text: string) => void,
  onError: (msg: string) => void,
  onEnd: () => void
): SpeechRecognitionInstance | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Rec) return null;

  const rec = new Rec();
  rec.lang = 'id-ID';
  rec.continuous = false;
  rec.interimResults = false;
  rec.onresult = (ev) => {
    const res = ev.results?.[ev.results.length - 1]?.[0]?.transcript;
    if (res) onTranscript(res);
  };
  rec.onerror = (ev) => {
    onError(ev.error === 'not-allowed' ? 'Izin mikrofon ditolak browser.' : `Sensor suara: ${ev.error}`);
  };
  rec.onend = onEnd;
  return rec;
}
