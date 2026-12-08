const assert = require("node:assert/strict");
const path = require("node:path");
const { waitForProjectReady } = require("./browser.cjs");

module.exports = async function checkAdditionalEdges(browser) {
  const page = await browser.newPage({
    viewport: { width: 1320, height: 920 },
  });
  try {
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner").click();
    await page.locator("#setupName").fill("Konzertreihe · Vorschau");
    await page.locator("#cw").fill("900");
    await page.locator("#ch").fill("1200");
    await page.locator("#cn").fill("3");
    await page.locator("#createProject").click();
    await waitForProjectReady(page);
    await page.evaluate(() => {
      p.carousel.objects = [];
      const designs = [
        ["#20365e", "#e9b84a", "NACHT", "KLANG"],
        ["#244e44", "#efae91", "ZWISCHEN", "TÖNEN"],
        ["#702e41", "#f1bb60", "AUF", "TAKT"],
      ];
      for (const [i, [bg, ink, first, second]] of designs.entries()) {
        const a = MKWCarouselPolicy.frame(p.carousel, i);
        const canvas = makeCanvas(a.w, a.h);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = ink;
        for (let k = 0; k < 10; k++) {
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(
            565,
            550,
            255 + k * 9,
            280 + k * 12,
            0.45,
            0,
            Math.PI * 2,
          );
          ctx.stroke();
        }
        ctx.fillStyle = ink;
        ctx.font = "bold 27px sans-serif";
        ctx.fillText(`0${i + 1} · KONZERTREIHE`, 72, 118);
        ctx.font = "bold 124px sans-serif";
        ctx.fillText(first, 70, 900);
        ctx.fillText(second, 70, 1018);
        const data = canvas.toDataURL(),
          id = "motion-art-" + i;
        p.images.push({
          id,
          data,
          original: data,
          name: "Sujet " + (i + 1),
          width: a.w,
          height: a.h,
        });
        p.carousel.objects.push(
          carouselDefault("image", {
            id: "visual-" + i,
            imageId: id,
            w: a.w,
            h: a.h,
            x: a.x,
            y: a.y,
          }),
        );
      }
      changed(false);
    });
    await page.locator("#carouselExport").click();
    await page.waitForFunction(
      () =>
        document.querySelectorAll("#exportNames .export-size[data-bytes]")
          .length === 3,
    );
    await page.locator("#reviewExport").click();
    await page.locator("#reviewImage").waitFor();
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".review-peek img:not([hidden])").length ===
        2,
    );
    await page.evaluate(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args);
        if (this.classList.contains("review-motion-mask")) animation.pause();
        return animation;
      };
    });

    const out = process.env.MKW_EDGE_CAPTURE;
    let index = 0;
    const frame = async () =>
      out &&
      page.screenshot({
        path: path.join(out, `frame-${String(index++).padStart(3, "0")}.png`),
      });
    await frame();
    const motion = page.locator(".review-motion");
    for (const [button, sign] of [
      ["#reviewNext", 1],
      ["#reviewPrevious", -1],
    ]) {
      await page.locator(button).press("Enter");
      await motion.waitFor();
      const getKeylines = () =>
        motion.evaluate((layer) =>
          Object.fromEntries(
            [...layer.querySelectorAll("[data-motion-role]")].map((node) => {
              const frames = node.getAnimations()[0].effect.getKeyframes();
              return [
                node.dataset.motionRole,
                frames.map((f) => ({
                  width: parseFloat(f.width),
                  x: new DOMMatrix(f.transform).m41,
                })),
              ];
            }),
          ),
        );
      const edges = await getKeylines();
      assert.equal(edges["edge-enter"][0].width, 0);
      assert(edges["edge-enter"][1].width > 0);
      assert(edges["edge-leave"][0].width > 0);
      assert.equal(edges["edge-leave"][1].width, 0);
      if (sign > 0) {
        assert(
          edges["edge-enter"][0].x > edges["edge-enter"][1].x,
          "right strip opens at outer right",
        );
      } else {
        assert(
          edges["edge-leave"][1].x > edges["edge-leave"][0].x,
          "right strip closes to outer right",
        );
      }
      if (out)
        for (let t = 0; t < 350; t += 25) {
          await motion.evaluate(async (layer, time) => {
            layer.getAnimations({ subtree: true }).forEach((a) => {
              a.currentTime = time;
            });
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
          }, t);
          await frame();
        }
      await motion.evaluate((layer) =>
        layer.getAnimations({ subtree: true }).forEach((a) => a.finish()),
      );
      await motion.waitFor({ state: "detached" });
      await frame();
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#reviewNext").press("Enter");
    await page.locator("#reviewImage").waitFor();
    assert.equal(await motion.count(), 0);
  } finally {
    await page.close();
  }
};
