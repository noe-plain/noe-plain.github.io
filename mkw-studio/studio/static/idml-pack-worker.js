"use strict";
// Package only validated layout and generated pixels, with no editor state.
importScripts(
  "./idml-spread-layout.js?v=b88947c968e6",
  "./idml-package.js?v=0f77899c1ffe",
);
self.onmessage = ({ data }) => {
  try {
    const packed = data?.projectArchive instanceof ArrayBuffer;
    const idml = MKWIDML.studioDocument(packed ? data.document : data);
    const bytes = packed
      ? MKWIDML.editableArchive(idml, new Uint8Array(data.projectArchive))
      : idml;
    self.postMessage({ bytes: bytes.buffer }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message || "IDML-Datei ungültig." });
  }
};
