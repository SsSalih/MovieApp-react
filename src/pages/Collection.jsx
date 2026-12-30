import { useEffect } from "react";
import { Navigate, useParams, useSearchParams } from "react-router";
import { Grid } from "../components/Media";
import { Empty, ErrorBox, Loading, Pager } from "../components/Ui";
import { COLLECTIONS, loadCollection } from "../lib/collections";
import { useAsync } from "../lib/useAsync";

function List({ collection: c }) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  const { loading, data, error } = useAsync(() => loadCollection(c, page), [page]);
  useEffect(() => { document.title = `${c.title} | Movie App`; }, [c]);
  return (
    <div className="wrap page">
      <div className="page-head"><div><h1>{c.title}</h1>{c.text && <p className="muted">{c.text}</p>}</div></div>
      {error && <ErrorBox message={error} />}
      {loading && !data ? <Loading /> : data && (
        <div className={loading ? "stale" : ""}>
          {data.items.length ? <Grid items={data.items} /> : <Empty title="Sonuç yok" text="Bu sayfada gösterilecek yapım bulunamadı." />}
          <Pager page={page} total={data.pages} onChange={(p) => setParams(p > 1 ? { page: p } : {})} />
        </div>
      )}
    </div>
  );
}

export default function Collection() {
  const { key } = useParams();
  const collection = COLLECTIONS.find((c) => c.key === key);
  return collection ? <List key={key} collection={collection} /> : <Navigate to="/" replace />;
}
