const test = require("node:test"),
  assert = require("node:assert/strict"),
  m = require("../static/campaign-model.js");
function fixture() {
  return {
    campaign: {
      version: 1,
      rows: [
        { imageId: "im1", pages: ["a", "b"] },
        { imageId: "im2", pages: ["c", "d"] },
      ],
      links: [],
    },
    images: [{ id: "im1" }, { id: "im2" }],
    carousel: {
      artboards: [
        { id: "a", w: 1080, h: 1920, x: 1000, y: 0 },
        { id: "b", w: 1080, h: 1080, x: 2300, y: 0 },
        { id: "c", w: 1080, h: 1920, x: 1000, y: 2300 },
        { id: "d", w: 1080, h: 1080, x: 2300, y: 2300 },
      ],
      objects: [
        {
          id: "t",
          type: "text",
          pageId: "a",
          x: 1100,
          y: 300,
          w: 800,
          h: 200,
          text: "Hallo",
          size: 70,
        },
        {
          id: "bg",
          type: "image",
          pageId: "a",
          campaignRole: "background",
          imageId: "im1",
          x: 1000,
          y: 0,
          w: 1080,
          h: 1920,
        },
      ],
    },
  };
}
let n = 0;
const id = () => `copy-${++n}`;
test("campaign links share only equal dimensions and retain property-specific overrides", () => {
  const q = fixture();
  m.reconcile(q, id);
  assert(m.valid(q));
  const o = q.carousel.objects.find((o) => o.id !== "t" && o.type === "text");
  assert.equal(o.pageId, "c");
  assert.equal(o.y, 2600);
  assert.equal(q.carousel.objects.length, 3);
  o.x += 50;
  m.reconcile(q, id);
  q.carousel.objects[0].text = "Neu";
  q.carousel.objects[0].x += 10;
  q.carousel.objects[0].size = 85;
  m.reconcile(q, id);
  assert.equal(o.text, "Neu");
  assert.equal(o.x, 1150);
  assert.equal(o.size, 85);
  assert.deepEqual(q.campaign.links[0].targets[0].overrides, ["x"]);
  assert(m.reset(q, o.id));
  assert.equal(o.x, 1110);
  assert.equal(o.text, "Neu");
});
test("extra images and later gradients stay local; deleted followers stay deleted across updates", () => {
  const q = fixture();
  q.carousel.objects.push({
    id: "extra",
    type: "image",
    pageId: "a",
    x: 10,
    y: 10,
    w: 100,
    h: 100,
    imageId: "im2",
  });
  m.reconcile(q, id);
  assert.equal(q.carousel.objects.filter((o) => o.type === "image").length, 2);
  const target = q.campaign.links[0].targets[0];
  q.carousel.objects = q.carousel.objects.filter((o) => o.id !== target.id);
  m.reconcile(q, id);
  q.carousel.objects[0].text = "Andere";
  m.reconcile(q, id);
  assert.equal(target.id, null);
  assert.deepEqual(target.last, {});
  assert.deepEqual(target.overrides, []);
  assert.equal(q.carousel.objects.filter((o) => o.type === "text").length, 1);
  assert(m.valid(q));
});
test("campaign link state survives JSON roundtrip and rejects missing referenced pages/objects", () => {
  const q = fixture();
  m.reconcile(q, id);
  const r = JSON.parse(JSON.stringify(q));
  assert(m.valid(r));
  r.campaign.links[0].targets[0].page = "missing";
  assert(!m.valid(r));
  const z = JSON.parse(JSON.stringify(q));
  z.campaign.rows[0].pages.push("a");
  assert(!m.valid(z));
});
test("master deletion removes linked copies while local photos remain", () => {
  const q = fixture();
  m.reconcile(q, id);
  q.carousel.objects = q.carousel.objects.filter((o) => o.id !== "t");
  m.reconcile(q, id);
  assert.equal(q.carousel.objects.length, 1);
  assert.equal(q.carousel.objects[0].id, "bg");
  assert(m.valid(q));
});

test("local text remains independent while position keeps following the master", () => {
  const q = fixture();
  m.reconcile(q, id);
  const link = q.campaign.links[0],
    target = q.carousel.objects.find((o) => o.id === link.targets[0].id);
  target.text = "Eigenständig";
  m.reconcile(q, id);
  q.carousel.objects[0].x += 35;
  q.carousel.objects[0].text = "Neue Vorlage";
  m.reconcile(q, id);
  assert.equal(target.text, "Eigenständig");
  assert.equal(target.x, 1135);
  assert.deepEqual(link.targets[0].overrides, ["text"]);
});

test("linked text shortening rebases individual character formatting without detaching position/content", () => {
  const q = fixture();
  m.reconcile(q, id);
  const source = q.carousel.objects.find((o) => o.id === "t"),
    link = q.campaign.links[0],
    target = q.carousel.objects.find((o) => o.id === link.targets[0].id);
  target.characterStyles = [{ start: 0, end: 5, size: 35, color: "#123456" }];
  target.x += 20;
  m.reconcile(q, id);
  source.text = "Hi";
  m.reconcile(q, id);
  assert.equal(target.text, "Hi");
  assert.equal(target.x, 1120);
  assert(target.characterStyles.every((s) => s.end <= 2));
  assert.equal(target.characterStyles[0].size, 35);
  assert(link.targets[0].overrides.includes("characterStyles"));
  assert(!link.targets[0].overrides.includes("text"));
});
test("local short content safely receives source character formatting without invalid ranges", () => {
  const q = fixture();
  m.reconcile(q, id);
  const source = q.carousel.objects.find((o) => o.id === "t"),
    link = q.campaign.links[0],
    target = q.carousel.objects.find((o) => o.id === link.targets[0].id);
  target.text = "A";
  m.reconcile(q, id);
  source.characterStyles = [{ start: 0, end: 5, size: 95 }];
  m.reconcile(q, id);
  assert.equal(target.text, "A");
  assert.deepEqual(target.characterStyles, [{ start: 0, end: 1, size: 95 }]);
  assert.deepEqual(link.targets[0].overrides, ["text"]);
});

test("formats use the top matching subject regardless of column and adopt new default layers", () => {
  const q = fixture();
  const [, b, , d] = q.carousel.artboards;
  // The format is the second column in the first row and the first in the next.
  q.campaign.rows[1].pages.reverse();
  q.carousel.objects.push(
    {
      id: "first-logo",
      type: "logo",
      campaignRole: "logo",
      pageId: b.id,
      source: "black",
      x: b.x + 25,
      y: b.y + 40,
      w: 320,
      h: 90,
      visible: false,
    },
    {
      id: "new-logo",
      type: "logo",
      campaignRole: "logo",
      pageId: d.id,
      source: "white",
      x: d.x + 100,
      y: d.y + 200,
      w: 600,
      h: 120,
      visible: true,
    },
  );
  m.reconcile(q, id, new Set([d.id]));
  const logo = q.carousel.objects.find((o) => o.id === "new-logo");
  assert.equal(logo.source, "black");
  assert.equal(logo.visible, false);
  assert.equal(logo.x - d.x, 25);
  assert.equal(logo.w, 320);
  assert.deepEqual(
    q.campaign.links.find((l) => l.source === "first-logo").targets[0]
      .overrides,
    [],
  );
  assert.equal(m.formats(q).get("1080x1080")[0].id, b.id);
  assert(m.valid(q));
});

test("after reordering, the top subject leads its own format and other local overrides survive", () => {
  const q = fixture();
  const [, b, , d] = q.carousel.artboards;
  q.images.push({ id: "im3" });
  q.campaign.rows.push({ imageId: "im3", pages: ["e"] });
  q.carousel.artboards.push({ ...d, id: "e", x: 0, y: 4500 });
  q.carousel.objects.push({
    ...q.carousel.objects[0],
    id: "square",
    pageId: b.id,
    x: b.x + 100,
    y: b.y + 300,
    text: "Quadrat",
  });
  m.reconcile(q, id);
  const square = q.campaign.links.find((l) => l.format === "1080x1080");
  const dText = q.carousel.objects.find(
    (o) => o.pageId === d.id && o.type === "text",
  );
  const eText = q.carousel.objects.find(
    (o) => o.pageId === "e" && o.type === "text",
  );
  dText.text = "Neue Vorlage";
  eText.x += 50;
  m.reconcile(q, id);
  q.campaign.rows.unshift(q.campaign.rows.splice(1, 1)[0]);
  m.reconcile(q, id);
  assert.equal(square.source, dText.id);
  assert.equal(eText.x, 150);
  assert.equal(eText.text, "Neue Vorlage");
  dText.size = 91;
  m.reconcile(q, id);
  assert.equal(eText.size, 91);
  assert.equal(
    q.carousel.objects.find((o) => o.id === "square").text,
    "Neue Vorlage",
  );
  assert.equal(q.carousel.objects.find((o) => o.id === "t").text, "Hallo");
  assert(m.valid(JSON.parse(JSON.stringify(q))));
});

test("legacy conversion preserves intentionally absent layers in existing outputs", () => {
  const q = fixture();
  const title = q.carousel.objects[0];
  title.campaignRole = "titles";
  const gradient = {
    ...title,
    id: "g",
    type: "gradient",
    campaignRole: "legacy-gradient",
  };
  q.carousel.objects.push(gradient);
  q.carousel.objects.push({ ...title, id: "c-t", pageId: "c", text: "Lokal" });
  m.reconcile(q, id, undefined, { preserveMissingRoles: true });
  assert(m.valid(q));
  const link = q.campaign.links.find((candidate) => candidate.source === "g");
  assert.equal(link.targets.find((target) => target.page === "c").id, null);
  assert.equal(
    q.carousel.objects.find((object) => object.id === "c-t").text,
    "Lokal",
  );
  m.reconcile(q, id);
  assert(
    !q.carousel.objects.some(
      (object) => object.pageId === "c" && object.type === "gradient",
    ),
  );
  q.carousel.artboards.push({ id: "e", w: 1080, h: 1920, x: 1000, y: 4600 });
  q.campaign.rows[1].pages.push("e");
  m.reconcile(q, id, new Set(["e"]));
  assert(
    q.carousel.objects.some(
      (object) => object.pageId === "e" && object.type === "gradient",
    ),
  );
});

test("explicit logo transfer scales slide-local geometry across formats, preserves locks and local layers", () => {
  const q = fixture(),
    c = q.carousel;
  for (const a of c.artboards.filter((a) => a.id === "b" || a.id === "d"))
    a.w = 540;
  const logo = (page, source, extra = {}) => {
    const a = c.artboards.find((a) => a.id === page);
    return {
      id: "logo-" + page,
      pageId: page,
      campaignRole: "logo",
      type: "logo",
      x: a.x + 80,
      y: a.y + 100,
      w: 300,
      h: 90,
      angle: 0,
      visible: true,
      source,
      opacity: 0.8,
      ...extra,
    };
  };
  c.objects.push(
    logo("a", "custom", {
      x: 1120,
      y: 200,
      w: 360,
      h: 108,
      angle: 12,
      visible: false,
    }),
    logo("b", "black"),
  );
  m.reconcile(q, id);
  const a = c.objects.find((o) => o.id === "logo-a"),
    b = c.objects.find((o) => o.id === "logo-b"),
    follower = c.objects.find((o) => o.type === "logo" && o.pageId === "d");
  // Put the b follower in a locked folder. Changing its master must not
  // update its geometry, visibility, source, or other existing properties.
  follower.folderId = "folder";
  c.folders = [{ id: "folder", locked: true }];
  const extra = {
    ...logo("b", "white"),
    id: "extra-logo",
    campaignLocal: true,
  };
  c.objects.push(extra);
  m.reconcile(q, id);
  const lockedBefore = structuredClone(follower),
    extraBefore = structuredClone(extra),
    sourceBefore = structuredClone(a),
    unrelated = structuredClone(c.objects.filter((o) => o.type !== "logo"));
  const plan = m.logoTransferPlan(q, a.id);
  assert.equal(plan.skipped, 1);
  assert.deepEqual(
    plan.changes.map((entry) => entry.id),
    [b.id],
  );
  assert(m.applyLogoTransfer(q, plan));
  m.reconcile(q, id);
  assert.deepEqual(
    [b.x, b.y, b.w, b.h, b.source, b.visible, b.angle, b.opacity],
    [2360, 100, 180, 54, "custom", false, 12, 0.8],
  );
  assert.deepEqual(follower, lockedBefore);
  assert.deepEqual(extra, extraBefore);
  assert.deepEqual(a, sourceBefore);
  assert.deepEqual(
    c.objects.filter((o) => o.type !== "logo"),
    unrelated,
  );
  assert(m.valid(q));
  assert.equal(m.logoTransferPlan(q, a.id).changes.length, 0);
  assert.equal(m.logoTransferPlan(q, follower.id), null);
  assert.equal(m.logoTransferPlan(q, extra.id), null);
  const saved = JSON.parse(JSON.stringify(q));
  m.reconcile(saved, id);
  assert.deepEqual(saved, q);
});

test("explicit logo transfer keeps missing logos missing and restores matching format links", () => {
  const q = fixture(),
    c = q.carousel;
  const a = c.artboards[0];
  const source = {
    id: "logo",
    type: "logo",
    campaignRole: "logo",
    pageId: a.id,
    x: a.x + 100,
    y: a.y + 90,
    w: 300,
    h: 100,
    angle: 0,
    visible: true,
    source: "white",
  };
  c.objects.push(source);
  m.reconcile(q, id);
  const follower = c.objects.find(
    (o) => o.type === "logo" && o.id !== source.id,
  );
  follower.source = "black";
  follower.visible = false;
  follower.y += 20;
  follower.opacity = 0.5;
  m.reconcile(q, id);
  const plan = m.logoTransferPlan(q, source.id);
  assert.equal(plan.missing, 2);
  assert.equal(plan.changes.length, 1);
  m.applyLogoTransfer(q, plan);
  m.reconcile(q, id);
  assert.equal(follower.source, "white");
  assert.equal(follower.visible, true);
  assert.equal(follower.y, 2390);
  assert.equal(follower.opacity, 0.5);
  const target = q.campaign.links.find((l) => l.source === source.id)
    .targets[0];
  assert.deepEqual(target.overrides, ["opacity"]);
  source.source = "black";
  m.reconcile(q, id);
  assert.equal(follower.source, "black");
  assert.equal(c.objects.filter((o) => o.type === "logo").length, 2);
  assert(m.valid(q));
});

test("FD layout fits centrally with one factor; editable styles and crops remain proportional", () => {
  const q = fixture();
  const frame = q.carousel.artboards[0];
  const [text, image] = q.carousel.objects;
  Object.assign(text, {
    textStyles: [{ size: 80, leading: [90], spaceAfter: 12 }],
    characterStyles: [{ start: 0, end: 5, size: 60, baselineShift: -4 }],
  });
  const mask = [{ x: 0.1, y: 0.2 }, { x: 1, y: 0 }, { x: 1, y: 1 }];
  Object.assign(image, { framePoints: mask, panX: -20, panY: 12, scale: 1.3, imageAngle: 17 });
  const shape = {
    id: "shape",
    type: "shape", pageId: "a", x: 1030, y: 100, w: 120, h: 240,
    radius: 20, strokeWidth: 6, strokeImageScale: 1.2, strokeImageX: -12,
    effects: { blur: 24, noise: 48 }, angle: 18,
  };
  const elsewhere = { ...shape, id: "other", pageId: "b" };
  const angle = {
    id: "angle", type: "angle", pageId: "a", x: 1030, y: 100, w: 120, h: 240,
    imageSourceId: "bg", panX: 12, scale: 1.5, thickness: 100, glow: 60, direction: "down",
  };
  q.carousel.objects.push(shape, elsewhere, angle);
  const beforeOther = structuredClone(elsewhere);
  const board = {
    campaignLegacyTexts: true,
    image: { x: 540, y: 960, scale: 0.5 },
    elements: { subtitle: { x: 100, y: 300, size: 70, visible: false } },
    textBox: { offset: 20, gaps: { subtitle: 40 } },
  };
  const format = { w: 740, h: 960 };
  assert.deepEqual(m.layoutTransform(frame, format), { factor: 0.5, dx: 100, dy: 0 });
  m.scaleLayout(q, frame, format, board);
  assert.deepEqual([text.x, text.y, text.w, text.h, text.size], [1150, 150, 400, 100, 35]);
  assert.deepEqual(text.textStyles, [{ size: 40, leading: [45], spaceAfter: 6 }]);
  assert.deepEqual(text.characterStyles, [{ start: 0, end: 5, size: 30, baselineShift: -2 }]);
  assert.deepEqual([image.x, image.w, image.panX, image.panY, image.scale, image.imageAngle], [1100, 540, -10, 6, 1.3, 17]);
  assert.deepEqual(image.framePoints, mask);
  assert.deepEqual([shape.radius, shape.strokeWidth, shape.strokeImageX, shape.strokeImageScale, shape.angle], [10, 3, -6, 1.2, 18]);
  assert.deepEqual(shape.effects, { blur: 12, noise: 48 });
  assert.deepEqual([angle.thickness, angle.glow, angle.panX, angle.scale, angle.direction, angle.imageSourceId], [50, 30, 6, 1.5, "down", "bg"]);
  assert.deepEqual(elsewhere, beforeOther);
  assert.deepEqual(board.elements.subtitle, { x: 150, y: 150, size: 35, visible: false });
  assert.deepEqual(board.image, { x: 370, y: 480, scale: 0.25 });
  assert.deepEqual(board.textBox, { offset: 10, gaps: { subtitle: 20 } });
});

test("FD layout preserves locks and disallows reflow of a visible sponsor strip", () => {
  const q = fixture(), frame = q.carousel.artboards[0], before = structuredClone(q);
  assert.throws(() => m.scaleLayout(q, frame, { w: 740, h: 960 }, {}, true), /Sponsorenleisten/);
  assert.deepEqual(q, before);
  q.carousel.folders = [{ id: "schutz", locked: true }];
  q.carousel.objects[1].folderId = "schutz";
  const locked = structuredClone(q);
  assert.throws(() => m.scaleLayout(q, frame, { w: 540, h: 960 }, {}), /gesperrte Ebenen/);
  assert.deepEqual(q, locked);
});
