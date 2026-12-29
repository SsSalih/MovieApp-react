import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Outlet } from "react-router";
import { Empty, Loading } from "../components/Ui";
import { api } from "../lib/api";
import { useLibrary } from "./LibraryContext";

const Context = createContext(null);
export const useBooks = () => useContext(Context);

// Bugünün tarihi, kullanıcının saat dilimiyle: 2026-12-30
export const today = () => new Date().toLocaleDateString("sv");

// Kitap sayfaları açılınca kitaplığı bir kez yükler.
export default function BooksLayout() {
  const { logout, setNotice } = useLibrary();
  const [books, setBooks] = useState(null);
  const [error, setError] = useState(null);
  const latest = useRef([]);
  const queues = useRef({});

  const write = useCallback((list) => {
    latest.current = list;
    setBooks(list);
  }, []);

  const failed = useCallback((e) => {
    if (e.status === 401) {
      logout();
      setNotice("Oturumun sona erdi, yeniden giriş yap.");
    } else setNotice(e.message);
  }, [logout, setNotice]);

  const load = useCallback(() => {
    setError(null);
    api("/books").then(write, (e) => (e.status === 401 ? logout() : setError(e.message)));
  }, [write, logout]);
  useEffect(load, [load]);

  const create = useCallback(async (book) => {
    try {
      const saved = await api("/books", { method: "POST", body: book });
      write([saved, ...latest.current]);
      return saved;
    } catch (e) {
      failed(e);
      return null;
    }
  }, [write, failed]);

  // Ekran hemen güncellenir; aynı kitabın istekleri sırayla gider.
  const update = useCallback((id, patch) => {
    const before = latest.current.find((b) => b.id === id);
    if (!before) return Promise.resolve(false);
    const next = { ...before, ...patch };
    if (patch.status === "read" && before.status !== "read") next.finishedOn = today();
    if (next.status !== "read") next.finishedOn = null;
    const swap = (from, to) => write(latest.current.map((b) => (b === from ? to : b)));
    swap(before, next);
    const send = async () => {
      try {
        swap(next, await api(`/books/${id}`, { method: "PUT", body: next }));
        return true;
      } catch (e) {
        swap(next, before);
        failed(e);
        return false;
      }
    };
    queues.current[id] = (queues.current[id] || Promise.resolve()).then(send);
    return queues.current[id];
  }, [write, failed]);

  const remove = useCallback(async (id) => {
    try {
      await api(`/books/${id}`, { method: "DELETE" });
      write(latest.current.filter((b) => b.id !== id));
      return true;
    } catch (e) {
      failed(e);
      return false;
    }
  }, [write, failed]);

  const value = useMemo(() => ({ books, create, update, remove }), [books, create, update, remove]);

  if (error)
    return <Empty title="Kitaplığın yüklenemedi" text={error}><button className="btn btn-primary" onClick={load}>Yeniden dene</button></Empty>;
  if (!books) return <Loading />;
  return <Context.Provider value={value}><Outlet /></Context.Provider>;
}
