import { useMemo, useRef, useSyncExternalStore } from "react";

/* Yarım kalan yapımlar. Bu cihazda saklanır; dizilerde son açılan bölüm tutulur. */

const KEY = "watchProgress";
const LIMIT = 40;
const MIN_SECONDS = 30; // açıp kapatılanlar listeye girmez
const DONE = 0.95; // son jenerik izlenmese de bitmiş sayılır
const SAVE_EVERY = 5000;

const listeners = new Set();
let entries = read();

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved.filter((e) => e?.id && (e.type === "movie" || e.type === "tv") && e.time >= 0) : [];
  } catch {
    return [];
  }
}

function commit(next) {
  entries = next.sort((a, b) => b.at - a.at).slice(0, LIMIT);
  try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch { /* yer yoksa yalnızca bu oturumda kalır */ }
  listeners.forEach((l) => l());
}

const same = (a, b) => a.type === b.type && a.id === b.id;
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

export const useProgressList = () => useSyncExternalStore(subscribe, () => entries);
export const progressOf = (media) => entries.find((e) => same(e, media));
export const removeProgress = (media) => { if (progressOf(media)) commit(entries.filter((e) => !same(e, media))); };
const save = (entry) => commit([{ ...entry, at: Date.now() }, ...entries.filter((e) => !same(e, entry))]);

// media: { type, id, title, poster, backdrop, season?, episode?, next?, source }
export function useProgress(media) {
  const latest = useRef(media);
  latest.current = media;
  const lastSave = useRef(0);

  return useMemo(() => {
    const current = () => {
      const m = { ...latest.current };
      delete m.next;
      return m;
    };
    const savedHere = () => {
      const m = latest.current;
      const saved = progressOf(m);
      return saved && saved.season === m.season && saved.episode === m.episode ? saved : null;
    };
    // Dizide sıradaki bölüme geçer, filmde kaydı siler.
    const finish = () => {
      const { next } = latest.current;
      const m = current();
      if (!next) return removeProgress(m);
      const saved = progressOf(m);
      if (saved?.season === next.season && saved.episode === next.episode) return;
      save({ ...m, ...next, time: 0, duration: 0 });
    };
    const record = (time, duration, now = false) => {
      if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0 || time < MIN_SECONDS) return;
      if (!now && Date.now() - lastSave.current < SAVE_EVERY) return;
      lastSave.current = Date.now();
      if (time >= duration * DONE) return finish();
      save({ ...current(), time: Math.floor(time), duration: Math.floor(duration) });
    };
    // Kalınan saniye; devam edilecek yer yoksa null.
    const resumeAt = (duration) => {
      const saved = savedHere();
      if (!saved || saved.time < MIN_SECONDS || (duration > 0 && saved.time >= duration * DONE)) return null;
      return Math.max(0, saved.time - 3);
    };
    return {
      record,
      finish,
      resumeAt,
      // Dakikası bilinmeyen oynatıcılar için: yalnızca neyin açıldığını saklar.
      remember: () => { if (!savedHere()?.duration) save({ ...current(), time: 0, duration: 0, opened: true }); },
      restore: (video) => {
        const time = resumeAt(video.duration);
        if (time !== null) video.currentTime = time;
      },
      events: {
        onTimeUpdate: (e) => { if (!e.currentTarget.paused) record(e.currentTarget.currentTime, e.currentTarget.duration); },
        onPause: (e) => record(e.currentTarget.currentTime, e.currentTarget.duration, true),
        onEnded: finish,
      },
    };
  }, []);
}
