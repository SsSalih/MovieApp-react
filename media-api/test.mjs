import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeTitle, scoreMatch } from "./matcher.mjs";
import { createServer } from "./server.mjs";

// 1. Unit tests for matcher
assert.equal(normalizeTitle("Dövüş Kulübü 1080p Dual TR Dublaj!"), "dovus kulubu");
assert.equal(normalizeTitle("Çağrı (HD Full İzle) Altyazılı"), "cagri");

const fightClub = {
  id: 550,
  title: "Dövüş Kulübü",
  originalTitle: "Fight Club",
  year: 1999,
  runtimeMin: 139,
};

const matchedRes = scoreMatch(fightClub, {
  externalId: "ext-1",
  embedUrl: "https://ornek-saglayici.com/embed/1",
  title: "Fight Club 1080p Dual TR Dublaj",
  year: 1999,
  durationMin: 138,
});
assert.equal(matchedRes.score, 100);
assert.equal(matchedRes.decision, "matched");

const reviewRes = scoreMatch(fightClub, {
  externalId: "ext-2",
  embedUrl: "https://ornek-saglayici.com/embed/2",
  title: "Fight Club",
  year: 2000,
});
assert.equal(reviewRes.score, 70);
assert.equal(reviewRes.decision, "pending_review");

const badYearRes = scoreMatch(fightClub, {
  externalId: "ext-3",
  embedUrl: "https://ornek-saglayici.com/embed/3",
  title: "Fight Club",
  year: 2015,
});
assert.equal(badYearRes.score, 0);
assert.equal(badYearRes.decision, "rejected");
assert.equal(badYearRes.reason, "year_mismatch");

const badDurationRes = scoreMatch(fightClub, {
  externalId: "ext-4",
  embedUrl: "https://ornek-saglayici.com/embed/4",
  title: "Fight Club",
  year: 1999,
  durationMin: 60,
});
assert.equal(badDurationRes.score, 65);
assert.equal(badDurationRes.decision, "pending_review");

const rejectedRes = scoreMatch(fightClub, {
  externalId: "ext-5",
  embedUrl: "https://ornek-saglayici.com/embed/5",
  title: "Alakasiz Film",
  year: 1999,
});
assert.equal(rejectedRes.decision, "rejected");

// 2. HTTP integration tests
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "media-api-test-"));
const tmpFile = path.join(tmpDir, "mappings.json");
const { server } = createServer({ mappingsFile: tmpFile, verifyIntervalMs: 0 });

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

try {
  // Health & CORS preflight
  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("access-control-allow-origin"), "*");
  const healthJson = await health.json();
  assert.equal(healthJson.ok, true);

  const preflight = await fetch(`${base}/check/550`, { method: "OPTIONS" });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

  // Auto-match >= 85 -> matched -> /check 200, /embed wrapper, /embed?mode=redirect 302
  const matchOk = await fetch(`${base}/admin/match`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      media: fightClub,
      provider: "custom-a",
      candidates: [
        {
          externalId: "a1",
          embedUrl: "https://ornek-saglayici.com/embed/abc",
          title: "Fight Club 1080p Dual",
          year: 1999,
          durationMin: 139,
          lang: "Dual",
          quality: "1080p",
        },
      ],
    }),
  });
  assert.equal(matchOk.status, 200);
  const matchOkJson = await matchOk.json();
  assert.equal(matchOkJson.mapping.status, "matched");

  const checkOk = await fetch(`${base}/check/550`);
  assert.equal(checkOk.status, 200);
  const checkOkJson = await checkOk.json();
  assert.equal(checkOkJson.available, true);
  assert.equal(checkOkJson.streams.length, 1);

  const embedWrap = await fetch(`${base}/embed/550`);
  assert.equal(embedWrap.status, 200);
  assert.equal(embedWrap.headers.get("referrer-policy"), "no-referrer");
  const embedHtml = await embedWrap.text();
  assert.ok(embedHtml.includes('referrerpolicy="no-referrer"'));
  assert.ok(embedHtml.includes("https://ornek-saglayici.com/embed/abc"));

  const embedRedirect = await fetch(`${base}/embed/550?mode=redirect`, { redirect: "manual" });
  assert.equal(embedRedirect.status, 302);
  assert.equal(embedRedirect.headers.get("location"), "https://ornek-saglayici.com/embed/abc");

  // Auto-match 65-84 -> pending_review -> /check MUST return 404
  const matrix = { id: 603, title: "The Matrix", originalTitle: "The Matrix", year: 1999, runtimeMin: 136 };
  const matchPending = await fetch(`${base}/admin/match`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      media: matrix,
      provider: "custom-b",
      candidates: [
        {
          externalId: "b1",
          embedUrl: "https://ornek-saglayici.com/embed/xyz",
          title: "The Matrix",
          year: 2000,
        },
      ],
    }),
  });
  assert.equal(matchPending.status, 200);
  const matchPendingJson = await matchPending.json();
  assert.equal(matchPendingJson.mapping.status, "pending_review");

  const checkPending = await fetch(`${base}/check/603`);
  assert.equal(checkPending.status, 404);

  // Approve pending_review via PATCH -> /check now returns 200
  const approved = await fetch(`${base}/admin/mappings/${matchPendingJson.mapping.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "matched" }),
  });
  assert.equal(approved.status, 200);

  const checkApproved = await fetch(`${base}/check/603`);
  assert.equal(checkApproved.status, 200);

  // Delete mapping -> /check returns 404
  const del = await fetch(`${base}/admin/mappings/${matchPendingJson.mapping.id}`, { method: "DELETE" });
  assert.equal(del.status, 200);
  const checkAfterDel = await fetch(`${base}/check/603`);
  assert.equal(checkAfterDel.status, 404);

  console.log("All media-api tests passed.");
} finally {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
