const { test } = require("node:test");
const assert = require("node:assert/strict");
globalThis.MKWCarouselPolicy = require("../static/carousel-policy.js");
globalThis.MKWIDMLSpreadLayout = require("../static/idml-spread-layout.js");

function makeProject(campaign = false) {
  const artboards = Array.from({ length: 11 }, (_, i) => ({
    id: "slide-" + i,
    w: 840,
    h: 360,
    x: (i % 6) * 840,
    y: Math.floor(i / 6) * 360,
  }));
  const ids = artboards.map(({ id }) => id);
  return {
    ids,
    project: {
      campaign,
      carousel: {
        layout: "free",
        n: ids.length,
        artboards,
        pageStructure: { groups: [ids.slice(0, 6), ids.slice(6)] },
      },
    },
  };
}

test("the object export allows ten selected slides across multiple authored rows", async () => {
  const { planObjectIDMLPages } = await import(
    "../static/studio-idml-objects.mjs"
  );
  const { ids, project } = makeProject();
  const result = planObjectIDMLPages(project, ids.slice(0, 10), true);
  assert.deepEqual(
    result.pages.map(({ frame }) => frame.id),
    ids.slice(0, 10),
  );
  assert.deepEqual(
    result.spreads.map(({ pages }) => pages.length),
    [6, 4],
  );
});

test("an eleventh slide is rejected even if no individual row exceeds ten", async () => {
  const { planObjectIDMLPages } = await import(
    "../static/studio-idml-objects.mjs"
  );
  for (const campaign of [false, true]) {
    const { project } = makeProject(campaign);
    assert.throws(
      () => planObjectIDMLPages(project, null, !campaign),
      /insgesamt höchstens 10 Slides/,
    );
  }
});
