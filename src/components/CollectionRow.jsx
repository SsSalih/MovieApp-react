import { useEffect, useRef, useState } from "react";
import { useLibrary } from "../context/LibraryContext";
import { homePage, loadCollection } from "../lib/collections";
import { useAsync } from "../lib/useAsync";
import { Strip } from "./Media";

function Row({ collection: c }) {
  const { status, list } = useLibrary();
  // İzlenenler yüklenirken elenir; sonradan işaretlenen kart yerinden oynamaz.
  const { loading, data } = useAsync(async () => {
    const { items } = await loadCollection(c, homePage(c));
    const seen = new Set(list.filter((e) => e.watched || e.dismissed).map((e) => `${e.mediaType}${e.externalApiId}`));
    return items.filter((m) => !seen.has(`${m.type}${m.id}`));
  }, [c.key, status]);
  if (loading && !data) return <div className="row-wait" />;
  return <Strip title={c.title} text={c.text} to={`/collections/${c.key}`} items={data} />;
}

// Satır, ekrana yaklaşınca yüklenir.
export default function CollectionRow({ collection }) {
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
  return <div ref={ref}>{near ? <Row collection={collection} /> : <div className="row-wait" />}</div>;
}
