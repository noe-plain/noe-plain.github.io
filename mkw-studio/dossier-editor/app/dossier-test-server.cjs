const {createServer}=require("node:http");
const {readFile}=require("node:fs/promises");
const {resolve,extname,sep}=require("node:path");
const root=resolve(__dirname,"../../..");
const local="/mkw-studio/dossier-editor/app/";
const mime={".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".typ":"text/plain",".wasm":"application/wasm",".svg":"image/svg+xml"};
const server=createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,"http://localhost").pathname;
    const file=resolve(root, "."+path, ...(path.endsWith("/")?["index.html"]:[]));
    if(!file.startsWith(root+sep+"mkw-studio"+sep)) return res.writeHead(403).end();
    res.writeHead(200,{"content-type":mime[extname(file)]??"application/octet-stream"}).end(await readFile(file));
  } catch { if(!res.headersSent) res.writeHead(404); res.end(); }
});
module.exports = {server, local};
