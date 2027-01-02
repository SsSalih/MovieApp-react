import { useEffect, useRef, useState } from "react";
import { useLibrary } from "../context/LibraryContext";
import { loadHome, loadSimilar } from "../lib/collections";
import { useAsync } from "../lib/useAsync";
import { Strip } from "./Media";

// Kütüphanede hiç kaydı olmayan benzer yapımlar; az sonuç varsa satır çıkmaz.
function Similar({ entry }) {
  const { list } = useLibrary();
  const { loading, data } = useAsync(async () => {
    const items = await loadSimilar(entry);
    const known = new Set(list.map((e) => `${e.mediaType}${e.externalApiId}`));
    return items.filter((m) => !known.has(`${m.type}${m.id}`));
  }, [entry.mediaType, entry.externalApiId]);
  if (loading && !data) return <div className="row-wait" />;
  return data?.length >= 4 ? <Strip title={`“${entry.title}” sevdiğin için`} items={data} dismissible /> : null;
}

function Row({ collection: c, shown }) {
  const { status, list } = useLibrary();
  // İzlenenler yüklenirken elenir; sonradan işaretlenen kart yerinden oynamaz.
  const { loading, data } = useAsync(async () => {
    const seen = new Set(list.filter((e) => e.watched || e.dismissed).map((e) => `${e.mediaType}${e.externalApiId}`));
    return loadHome(c, shown, seen);
  }, [c.key, status]);
  if (loading && !data) return <div className="row-wait" />;
  return <Strip title={c.title} text={c.text} to={`/collections/${c.key}`} items={data} />;
}

// Satır, ekrana yaklaşınca yüklenir.
function WhenNear({ children }) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: "600px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref}>{near ? children : <div className="row-wait" />}</div>;
}

export const SimilarRow = ({ entry }) => <WhenNear><Similar entry={entry} /></WhenNear>;

export default function CollectionRow({ collection, shown }) {
  return <WhenNear><Row collection={collection} shown={shown} /></WhenNear>;
}
