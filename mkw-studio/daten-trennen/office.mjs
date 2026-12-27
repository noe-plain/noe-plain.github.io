// Create new, value-only Office files. Never pass through document properties,
// comments, hidden sheets, links, tracked changes or executable formulas.
import { unzipSync, zipSync, strToU8, strFromU8 } from "../../portfolio/diashow/vendor/fflate.mjs";

const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const x = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const mime = "application/vnd.openxmlformats-officedocument.";
const ms = mime + "spreadsheetml.";
const children = (node, name) => Array.from(node.getElementsByTagNameNS("*", name));
const first = (node, name) => node.getElementsByTagNameNS("*", name)[0];
const hidden = node => ["1","true"].includes(node.getAttribute("hidden"));
function xml(bytes) {
  if (!bytes) throw Error("Dieser Dokumentteil fehlt.");
  const source = strFromU8(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error("Nicht unterstützte Dokumentstruktur.");
  const tree = new DOMParser().parseFromString(source, "application/xml");
  if (first(tree,"parsererror")) throw Error("Die Datei ist beschädigt.");
  return tree;
}
function unpack(bytes) {
  let size = 0;
  return unzipSync(bytes, { filter: entry => {
    if (!/^(word\/document|xl\/(workbook|worksheets\/sheet\d+|sharedStrings|styles))\.xml$|^xl\/_rels\/workbook\.xml\.rels$/.test(entry.name)) return false;
    size += entry.originalSize;
    if (size > 20_000_000) throw Error("Dokument zu gross. Kopiere den benötigten Ausschnitt.");
    return true;
  }});
}
function readDocx(parts) {
  const doc = xml(parts["word/document.xml"]);
  const paragraph = node => children(node,"r").filter(r=>!first(r,"vanish"))
    .flatMap(r=>Array.from(r.children, child=>({t:child.textContent,tab:"\t",br:"\n",cr:"\n"}[child.localName] || ""))).join("");
  return Array.from(first(doc,"body").children, node => {
    if (node.localName === "p") return paragraph(node);
    if (node.localName === "tbl") return children(node,"tr").map(row=>
      children(row,"tc").map(c=>children(c,"p").map(paragraph).join(" ")).join("\t")).join("\n");
    return "";
  }).join("\n");
}
const letters = n => (n>26 ? letters(Math.floor((n-1)/26)) : "") + String.fromCharCode(65+(n-1)%26);
function workbook(parts) {
  const book = xml(parts["xl/workbook.xml"]);
  const paths = new Map(children(xml(parts["xl/_rels/workbook.xml.rels"]),"Relationship")
    .map(r=>[r.getAttribute("Id"),r.getAttribute("Target")?.replace(/^\/?xl\//,"")]));
  const text = node => children(node,"t").filter(t => t.parentNode.localName !== "rPh").map(t=>t.textContent).join("");
  const strings = parts["xl/sharedStrings.xml"] ? children(xml(parts["xl/sharedStrings.xml"]),"si").map(text) : [];
  const date1904 = ["1","true"].includes(first(book,"workbookPr")?.getAttribute("date1904"));
  const styles = parts["xl/styles.xml"] && first(xml(parts["xl/styles.xml"]),"cellXfs");
  const formats = styles ? children(styles,"xf").map(n=>Number(n.getAttribute("numFmtId"))) : [];
  const sheets = children(book,"sheet").filter(s=>!["hidden","veryHidden"].includes(s.getAttribute("state")));
  return sheets.map(sheet => ({
    name:sheet.getAttribute("name"),
    read() {
      const path = paths.get(sheet.getAttributeNS(rel,"id") || sheet.getAttribute("r:id"));
      const doc = xml(parts["xl/"+path]);
      const omit = new Set();
      for (const col of children(doc,"col").filter(hidden))
        for (let i=Number(col.getAttribute("min"));i<=Math.min(16384, Number(col.getAttribute("max"))) && i>=1;i++) omit.add(i);
      const rows = [];
      let width = 0, missing = 0;
      for (const row of children(doc,"row")) {
        if (hidden(row)) continue;
        const cells = [];
        let n = 0;
        for (const c of children(row,"c")) {
          const name = c.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
          n = name ? [...name].reduce((k,ch)=>k*26+ch.charCodeAt(0)-64,0) : n+1;
          if (omit.has(n)) continue;
          const type = c.getAttribute("t");
          const v = first(c,"v")?.textContent || "";
          if (!v && first(c,"f")) missing++;
          let value = type === "s" ? strings[Number(v)] : type === "inlineStr" ? text(c) : v;
          if (value == null) throw Error("Ungültiger Excel-Textverweis.");
          if (!value) continue;
          if (n>512) throw Error("Bitte höchstens 512 Spalten auswählen.");
          if (type === "b") value = v==="1" ? "WAHR" : "FALSCH";
          if ((!type || type==="n") && [14,15,16,17,22].includes(formats[Number(c.getAttribute("s"))])) {
            const date = new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:30)+Number(v)*86400000);
            if (Number.isFinite(date.valueOf())) value = date.toISOString().slice(0,10);
          }
          cells[n-1] = value;
          width = Math.max(width,n);
        }
        if (cells.length) rows.push(cells);
        if (width*rows.length>200000) throw Error("Bitte höchstens 200 000 Zellen auswählen.");
      }
      const cols = Array.from({length:width},(_,i)=>i).filter(i=>!omit.has(i+1));
      return {rows:rows.map(r=>cols.map(i=>r[i]??"")), missing};
    },
  }));
}
export async function openOffice(file) {
  if (file.size>12_000_000) throw Error("Maximal 12 MB. Kopiere bei grösseren Dateien nur den benötigten Teil.");
  const parts = unpack(new Uint8Array(await file.arrayBuffer()));
  if (file.name.toLowerCase().endsWith(".docx")) return {text:readDocx(parts)};
  return {sheets:workbook(parts)};
}
function safe(s) {
  return s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll("\r","&#13;");
}
export function officeFile(rows, excel) {
  const base = excel ? "xl/workbook.xml" : "word/document.xml";
  const type = excel ? "spreadsheetml.sheet" : "wordprocessingml.document";
  const link = (kind,path) => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+kind+'" Target="'+path+'"/></Relationships>';
  const data = {
    "[Content_Types].xml":strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/'+base+'" ContentType="'+mime+type+'.main+xml"/>'+(excel?'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="'+ms+'worksheet+xml"/>':'')+'</Types>'),
    "_rels/.rels":strToU8(link("officeDocument",base)),
  };
  if (excel) {
    data[base]=strToU8('<workbook xmlns="'+x+'" xmlns:r="'+rel+'"><sheets><sheet name="Daten" sheetId="1" r:id="rId1"/></sheets></workbook>');
    data["xl/_rels/workbook.xml.rels"]=strToU8(link("worksheet","worksheets/sheet1.xml"));
    data["xl/worksheets/sheet1.xml"]=strToU8('<worksheet xmlns="'+x+'"><sheetData>'+rows.map((row,i)=>
      '<row r="'+(i+1)+'">'+row.map((cell,j)=>{
        if(cell.length>32767) throw Error("Eine Zelle ist für Excel zu lang.");
        return '<c r="'+letters(j+1)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+safe(cell)+'</t></is></c>';
      }).join("")+'</row>').join("")+'</sheetData></worksheet>');
  } else {
    data[base]=strToU8('<w:document xmlns:w="'+word+'"><w:body>'+rows[0][0].split("\n").map(line=>
      '<w:p><w:r><w:t xml:space="preserve">'+safe(line)+'</w:t></w:r></w:p>').join("")+'</w:body></w:document>');
  }
  return new Blob([zipSync(data,{level:3})],{type:mime+type});
}
