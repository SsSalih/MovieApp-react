import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, getToken, setToken } from "../lib/api";

const Context = createContext(null);
export const useLibrary = () => useContext(Context);

const keyOf = (type, id) => `${type}:${id}`;
const EMPTY = { watched: false, liked: false, watchlisted: false, dismissed: false, score: null, note: null };

export function LibraryProvider({ children }) {
  const [user, setUser] = useState(null);
  const [entries, setEntries] = useState({});
  const [status, setStatus] = useState(getToken() ? "loading" : "guest"); // loading | guest | ready | error
  const [notice, setNotice] = useState(null);
  const latest = useRef(entries);
  const queues = useRef({});

  const write = useCallback((key, value) => {
    const next = { ...latest.current };
    if (value) next[key] = value;
    else delete next[key];
    latest.current = next;
    setEntries(next);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    latest.current = {};
    setEntries({});
    setUser(null);
    setStatus("guest");
  }, []);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const [profile, list] = await Promise.all([api("/account"), api("/library")]);
      const map = Object.fromEntries(list.map((e) => [keyOf(e.mediaType, e.externalApiId), e]));
      latest.current = map;
      setEntries(map);
      setUser(profile);
      setStatus("ready");
    } catch (e) {
      if (e.status === 401) logout();
      else {
        setNotice(e.message);
        setStatus("error");
      }
    }
  }, [logout]);

  useEffect(() => {
    if (getToken()) load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const login = useCallback(async (email, password) => {
    const { token } = await api("/auth", { method: "POST", body: { email, password } });
    setToken(token);
    await load();
  }, [load]);

  // media: normalize() çıktısı. Ekran hemen güncellenir, kayıt arkadan gider;
  // aynı yapım için istekler sırayla gönderilir.
  const update = useCallback((media, patch) => {
    const key = keyOf(media.type, media.id);
    const before = latest.current[key];
    const next = {
      ...EMPTY, ...before,
      mediaType: media.type, externalApiId: media.id, title: media.title,
      posterPath: media.poster, releaseYear: media.year, genreIds: media.genreIds,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    if (patch.score) next.watched = true;
    if (patch.watched === false) next.score = null;
    if (next.watched) next.watchlisted = false;
    if (next.watched || next.liked || next.watchlisted) next.dismissed = false;
    const keep = next.watched || next.liked || next.watchlisted || next.dismissed || next.note;
    write(key, keep ? next : null);

    const send = async () => {
      try {
        const saved = await api(`/library/${media.type}/${media.id}`, { method: "PUT", body: next });
        if (latest.current[key] === next || (!keep && !latest.current[key])) write(key, saved);
        return true;
      } catch (e) {
        if (e.status === 401) {
          logout();
          setNotice("Oturumun sona erdi, yeniden giriş yap.");
        } else {
          if (latest.current[key] === next || (!keep && !latest.current[key])) write(key, before);
          setNotice(`Kaydedilemedi: ${e.message}`);
        }
        return false;
      }
    };
    queues.current[key] = (queues.current[key] || Promise.resolve()).then(send);
    return queues.current[key];
  }, [write, logout]);

  const value = useMemo(() => ({
    user, setUser, status, notice, setNotice, entries,
    list: Object.values(entries),
    entryOf: (type, id) => entries[keyOf(type, id)],
    login, logout, update, reload: load,
  }), [user, status, notice, entries, login, logout, update, load]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
