const assert = require("node:assert/strict");
const { launch } = require("./browser.cjs");

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.env.STUDIO_URL);
    await page.locator("#startDesigner:not(:disabled)").waitFor();
    const result = await page.evaluate(async () => {
      const canvas = makeCanvas(640, 800),
        ctx = canvas.getContext("2d"),
        pixels = ctx.createImageData(canvas.width, canvas.height);
      let seed = 17;
      for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        pixels.data[i] = seed & 255;
        pixels.data[i + 1] = (seed >>> 8) & 255;
        pixels.data[i + 2] = (seed >>> 16) & 255;
        pixels.data[i + 3] = i === 0 ? 0 : 255;
      }
      ctx.putImageData(pixels, 0, 0);
      const png = new File(
        [await new Promise((resolve) => canvas.toBlob(resolve, "image/png"))],
        "K02-Test.png",
        { type: "image/png" },
      );
      let responseRoundTrips = 0;
      const read = async (file) => {
        const reply = await api("/api/import", file);
        if (reply instanceof Response) responseRoundTrips++;
        return reply.json();
      };
      const calls = 12,
        trials = [];
      let result;
      for (let run = 0; run < 3; run++) {
        const start = performance.now();
        for (let i = 0; i < calls; i++) result = await read(png);
        trials.push(performance.now() - start);
      }
      const data = result.data,
        decoded = await createImageBitmap(await (await fetch(data)).blob()),
        check = makeCanvas(decoded.width, decoded.height),
        checkCtx = check.getContext("2d");
      checkCtx.drawImage(decoded, 0, 0);
      decoded.close();
      const sampled = checkCtx.getImageData(0, 0, 3, 1).data;
      const svg = await read(
        new File(
          [
            '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="10"><rect width="8" height="10" fill="red"/></svg>',
          ],
          "K02-Test.svg",
          { type: "image/svg+xml" },
        ),
      );
      let invalid;
      try {
        await read(
          new File(["not an image"], "K02-Test.png", { type: "image/png" }),
        );
        invalid = false;
      } catch {
        invalid = true;
      }
      const bytes = new Uint8Array(await (await fetch(data)).arrayBuffer());
      const digest = [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      ]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      return {
        width: result.width,
        height: result.height,
        warning: result.warning,
        captureDate: result.captureDate,
        captureDay: result.captureDay,
        pngMatches: sampled
          .slice(4)
          .every((byte, i) => byte === pixels.data[i + 4]),
        alpha: sampled[3],
        svg: [svg.width, svg.height],
        invalid,
        calls,
        trials,
        responseRoundTrips,
        bytes: bytes.length,
        digest,
      };
    });
    assert.equal(result.width, 640);
    assert.equal(result.height, 800);
    assert.match(result.warning, /Farbkonvertierung/);
    assert.equal(result.captureDate, "");
    assert.equal(result.captureDay, "");
    assert.equal(result.pngMatches, true);
    assert.equal(result.alpha, 0);
    assert.deepEqual(result.svg, [8, 10]);
    assert.equal(result.invalid, true);
    assert.equal(
      result.responseRoundTrips,
      process.env.MKW_MEASURE_LEGACY_IMPORT ? result.calls * 3 + 1 : 0,
      "Static import does not require opening a JSON response body",
    );
    assert.deepEqual(errors, []);
    // Informational only: hard timing thresholds are not portable across CI.
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
