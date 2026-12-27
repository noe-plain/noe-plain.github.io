import { unpackOffice, buildOfficeFile } from "./office.mjs?v=20261227-office";

self.onmessage = ({data}) => {
  try {
    if (data.operation === "unpack") {
      const value = unpackOffice(data.bytes);
      // Several stored entries can share a backing buffer. Transfer each once.
      const transfer = [...new Set(Object.values(value).map(part=>part.buffer))];
      self.postMessage({value},transfer);
    } else if (data.operation === "export") {
      self.postMessage({value:buildOfficeFile(data.rows,data.excel)});
    } else throw Error("Unbekannte Office-Verarbeitung.");
  } catch(error) {
    self.postMessage({error:error.message || "Office-Datei konnte nicht verarbeitet werden."});
  }
};
