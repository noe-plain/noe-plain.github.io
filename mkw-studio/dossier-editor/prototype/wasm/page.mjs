const button = document.querySelector("button");
const output = document.querySelector("iframe");
const download = document.querySelector("a");
const status = document.querySelector("[role=status]");
const source = await fetch("fixture.typ").then((response) => {
  if (!response.ok) throw new Error("Testvorlage fehlt");
  return response.text();
});
const worker = new Worker("worker.mjs", { type: "module" });
let previous;
worker.onmessage = ({ data }) => {
  button.disabled = false;
  if (data.error) {
    status.textContent = data.error;
    return;
  }
  const blob = new Blob([data.bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  output.src = download.href = url;
  output.hidden = download.hidden = false;
  if (previous) URL.revokeObjectURL(previous);
  previous = url;
  status.textContent = JSON.stringify({ bytes: blob.size, initMs: data.initMs, compileMs: data.compileMs });
};
button.onclick = () => {
  button.disabled = true;
  status.textContent = "PDF wird erstellt";
  worker.postMessage(source);
};
