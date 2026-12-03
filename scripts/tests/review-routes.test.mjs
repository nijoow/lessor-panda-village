import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

function reviewPage(environment) {
  return loadSource("src/app/review/[edition]/page.tsx", {
    "next/navigation": { notFound() { throw new Error("not found"); } },
    "@/components/world/PlayerQualityReview": { PlayerQualityReview: () => null },
  }, { process: { env: { NODE_ENV: environment } } }).default;
}

function request(edition, query = {}) {
  return { params: Promise.resolve({ edition }), searchParams: Promise.resolve(query) };
}

test("each edition keeps its character, camera and gesture options", async () => {
  const render = reviewPage("development");
  for (const [edition, view, wave] of [
    ["canon", "front", false], ["portrait", "front", false],
    ["contour", "quarter", false], ["round", "quarter", false],
    ["studio", "quarter", false], ["turntable", "quarter", false],
    ["gesture", "quarter", true], ["polish", "quarter", true],
  ]) {
    const { props } = await render(request(edition, { character: "remi", angle: "quarter", pose: "wave" }));
    assert.deepEqual([props.edition, props.character, props.initialView, props.waveStill], [edition, "remi", view, wave]);
  }
  const { props } = await render(request("gesture", { character: ["repa", "remi"] }));
  assert.deepEqual([props.character, props.initialView, props.waveStill], ["pair", "front", false]);
});

test("unknown editions and production review URLs return not found", async () => {
  await assert.rejects(reviewPage("development")(request("unknown")), /not found/);
  await assert.rejects(reviewPage("production")(request("polish")), /not found/);
});
