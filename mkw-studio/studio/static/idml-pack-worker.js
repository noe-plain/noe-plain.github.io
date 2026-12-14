"use strict";
// Package only validated layout and generated pixels, with no editor state.
importScripts(
  "./idml-spread-layout.js?v=a6302e12295a",
  "./idml-package.js?v=c20aa66c7663",
);
self.onmessage = ({ data }) => {
  try {
    const bytes = MKWIDML.studioDocument(data);
    self.postMessage({ bytes: bytes.buffer }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message || "IDML-Datei ungültig." });
  }
};
