import { bindTables } from "./tables.mjs";
import { types, suggestions, columnType, asText, parseTable, detectCsvDelimiter, separate, restore, validate } from "./mapping.mjs?v=20261227-csv";
import { officeFile, openOffice } from "./office.mjs?v=20261227-office";

const $ = id => document.getElementById(id);
const input = $("input"), table = $("table"), chooser = $("maps"), dialog = $("lists");
const prefix = "mkw-private-list:", lists = new Map(), selected = new Map(), found = new Map();
let back = false, rows = [], columns = [], sheets, output, active, page = 0, delay, version = 0;
const excluded = new Set(), drafts = new Map();
// Textareas normalise CR/CRLF to LF. Retain untouched imported table text
// separately so quoted cell line endings survive the round trip.
let importedTableText = null;
let importJob = null, exportJob = null, loadedSheet = 0;
function cancelImport() {
  if (importJob) importJob.abort();
  importJob = null;
  $("run").disabled=false;
}
function beginImport() {
  cancelImport();
  if (delay) analyse();
  hideResult();
  const job = new AbortController();
  importJob=job;
  $("run").disabled=true;
  say("Datei wird gelesen …");
  return job;
}
function finishImport(job) {
  if (importJob!==job) return false;
  importJob=null;
  $("run").disabled=false;
  return true;
}
function cancelExport() {
  if (!exportJob) return;
  exportJob.abort();
  exportJob=null;
  $("download").disabled=false;
  $("download").textContent=table.checked ? "Excel (.xlsx)" : "Word (.docx)";
}
const tables = bindTables({
  input, result:$("result"), columns:$("columns"),
  onTerm:s=>{ if(s && !/[\t\n]/.test(s) && input.value.includes(s)) $("term").value=s; },
});
const node = (tag, text, css) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (css) el.className = css;
  return el;
};
function say(message = "", error = false) {
  $("notice").textContent = message;
  $("notice").toggleAttribute("data-error",error);
  if (message && error) $("notice").scrollIntoView({block:"nearest"});
}
function hideResult() {
  cancelExport();
  output = null;
  tables.output(null);
  $("empty").hidden = false;
  $("output").hidden = true;
  $("missing").hidden = true;
  $("unused").textContent = "";
  $("result").value = $("report").textContent = $("warning").textContent = "";
  say();
}
function chooseType(kind, title) {
  const menu = node("select");
  menu.setAttribute("aria-label",title);
  for (const [key,label] of Object.entries(types)) menu.add(new Option(label,key));
  menu.value = kind;
  return menu;
}
for (const [key,label] of Object.entries(types)) $("type").add(new Option(label,key));

function download(blob, name) {
  const a = node("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const keyFor = list => list.id.slice(0,8).toUpperCase();
function describe(list) {
  return keyFor(list)+(list.format==="MKW-Privat-1" ? " (alt)" : "")+" · "+new Date(list.created).toLocaleString("de-CH",{dateStyle:"short",timeStyle:"short"})+" · "+list.entries.length+" Kürzel";
}
function listMenu(id) {
  chooser.replaceChildren(new Option("Liste wählen …",""));
  const library = $("library");
  library.replaceChildren();
  const sorted = [...lists.values()].sort((a,b)=>b.created-a.created);
  if (!sorted.length) library.append(node("p","Noch keine Zuordnung gespeichert."));
  for (const list of sorted) {
    chooser.add(new Option(describe(list),list.id));
    const item = node("article"), actions = node("div",null,"row");
    const add = (text, fn, css) => {
      const b = node("button",text,css);
      b.onclick = fn;
      actions.append(b);
    };
    item.append(node("strong",describe(list)),actions);
    add("Verwenden",()=>{ dialog.close(); changeMode(true,list.id); chooser.value=list.id; });
    add("Privat sichern",()=>download(new Blob([JSON.stringify(list)],{type:"application/json"}),"PRIVAT-"+keyFor(list)+".mkw-liste"));
    add("Löschen",()=>{
      if (!confirm("Zuordnung "+keyFor(list)+" in diesem Browser löschen? Ohne Sicherung kannst du die Kürzel nicht mehr auflösen.")) return;
      try { localStorage.removeItem(prefix+list.id); }
      catch { say("Browser-Speicher nicht erreichbar. Prüfe die Website-Einstellungen.",true); return; }
      lists.delete(list.id);
      if (active?.id===list.id || chooser.value===list.id) { active=null; hideResult(); }
      listMenu(chooser.value);
      $("close").focus();
    },"delete");
    library.append(item);
  }
  if (lists.has(id)) chooser.value = id;
}
function save(list) {
  lists.set(list.id,list);
  listMenu(list.id);
  try { localStorage.setItem(prefix+list.id,JSON.stringify(list)); return true; }
  catch { return false; }
}
try {
  for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) {
    try {
      const list = validate(JSON.parse(localStorage.getItem(key)));
      if (key===prefix+list.id) lists.set(list.id,list);
    } catch { say("Eine gespeicherte Liste ist beschädigt. Importiere ihre Sicherung.",true); }
  }
} catch { say("Speichern im Browser ist deaktiviert. Sichere die Zuordnung als Datei.",true); }
listMenu();
$("history").onclick = ()=>dialog.showModal();
$("close").onclick = ()=>dialog.close();
$("loadList").onclick = ()=>{dialog.close();$("mapFile").click();};
$("import").onclick = ()=>$("mapFile").click();
chooser.onchange = hideResult;

function selectionRow(value, type, onChange) {
  const wrap = node("div",null,"selection");
  const label = node("label",null,"check");
  const check = node("input");
  check.type="checkbox";
  check.checked=!!type;
  label.append(check,node("span",value));
  const menu = chooseType(type || "DATEN","Kategorie für "+value);
  check.onchange = ()=>{onChange(check.checked ? menu.value : ""); hideResult();};
  menu.onchange = ()=>{check.checked=true;onChange(menu.value);hideResult();};
  wrap.append(label,menu);
  return wrap;
}
function listChoices() {
  const all = [...found];
  const start = page*10;
  $("more").hidden = all.length<=10;
  $("previous").disabled = page===0;
  $("next").disabled = start+10>=all.length;
  $("count").textContent = (start+1)+"–"+Math.min(start+10,all.length)+" von "+all.length;
  $("choices").replaceChildren(...all.slice(start,start+10).map(([value,kind])=>{
    const row = selectionRow(value,selected.get(value)||kind,t=>{
      if (t) { selected.set(value,t); excluded.delete(value); }
      else { selected.delete(value); excluded.add(value); }
    });
    row.querySelector("input").checked = selected.has(value);
    return row;
  }));
}
$("next").onclick = ()=>{page++;listChoices();};
$("previous").onclick = ()=>{page--;listChoices();};
function delimiter() { return $("delimiter").value==="tab" ? "\t" : $("delimiter").value; }
function parse() {
  const text = table.checked ? importedTableText ?? input.value : input.value;
  if (text.length>4_000_000) throw Error("Bitte einen kleineren Ausschnitt verarbeiten.");
  if (/"MKW-Privat-[12]"/.test(text)) throw Error("Diese Datei enthält private Originalwerte. Öffne sie über «Zuordnungen».");
  rows = table.checked ? parseTable(text,delimiter()) : [[text]];
  if (!rows.some(r=>r.some(v=>v.trim()))) throw Error("Füge zuerst einen Text oder eine Tabelle ein.");
  const width = rows.reduce((n,r)=>Math.max(n,r.length),0);
  if (width>512) throw Error("Maximal 512 Spalten. Wähle einen kleineren Ausschnitt.");
  return width;
}
function analyse(resetView=false) {
  tables.set(null,0,false,false,resetView);
  clearTimeout(delay);
  delay=null;
  hideResult();
  page = 0;
  found.clear();
  $("choices").replaceChildren();
  $("columns").replaceChildren();
  $("more").hidden = true;
  $("tableOptions").hidden = !table.checked;
  $("format").textContent = "XLSX, DOCX, CSV, TSV oder TXT";
  if (!input.value.trim()) return;
  try {
    const width = parse();
    if (table.checked && rows.length===1) $("header").checked=false;
    $("format").textContent = table.checked ? rows.length+" Zeilen · "+width+" Spalten" : input.value.length+" Zeichen";
    if (table.checked && back) tables.set(rows,width,$("header").checked,false,resetView);
    if (back) return;
    if (table.checked) {
      const titles = $("header").checked;
      columns = Array.from({length:width},(_,j)=>columns[j] ?? (titles ? columnType(rows[0][j] || "") : ""));
      columns.forEach((kind,j)=>{
        const name = titles && rows[0][j]?.trim() ? rows[0][j].trim() : "Spalte "+(j+1);
        $("columns").append(selectionRow(name,kind,t=>{columns[j]=t; tables.setColumn(j,!!t);}));
      });
    }
    if (table.checked) tables.set(rows,width,$("header").checked,true,resetView);
    const auto = suggestions(input.value);
    for (const [s,k] of selected) {
      if (auto.has(s) || input.value.includes(s)) found.set(s,k);
      else selected.delete(s);
    }
    for (const [s,k] of auto) {
      if (!found.has(s)) {found.set(s,k); if (!excluded.has(s)) selected.set(s,k);}
    }
    listChoices();
  } catch (e) { say(e.message,true); }
}
function resetOptions() {
  selected.clear(); excluded.clear(); columns=[]; $("term").value="";
  $("header").checked=true;
  $("delimiter").value="tab";
}
function clearInput() {
  cancelImport();
  version++;
  input.value="";
  importedTableText=null;
  table.checked=false;
  sheets=null;
  $("sheet").replaceChildren();
  $("chooseSheet").hidden=true;
  $("importNote").textContent="";
  resetOptions(); analyse(true);
}
function changeMode(next, id) {
  if (next!==back) {
    drafts.set(back, {
      value:input.value, importedTableText, table:table.checked, delimiter:$("delimiter").value, header:$("header").checked,
      note:$("importNote").textContent, sheets, sheet:String(loadedSheet), columns,
      selected:new Map(selected), excluded:new Set(excluded), term:$("term").value,
      list:chooser.value,
    });
    clearInput();
    back=next;
    const d=drafts.get(back);
    drafts.delete(back);
    if (d) {
      input.value=d.value;
      importedTableText=d.importedTableText;
      table.checked=d.table;
      $("delimiter").value=d.delimiter;
      $("header").checked=d.header;
      $("importNote").textContent=d.note;
      sheets=d.sheets;
      if (sheets) {
        $("sheet").replaceChildren(...sheets.map((s,i)=>new Option(s.name,String(i))));
        $("sheet").value=d.sheet;
        loadedSheet=Number(d.sheet);
        $("chooseSheet").hidden=sheets.length<2;
      }
      columns=d.columns;
      d.selected.forEach((k,s)=>selected.set(s,k));
      d.excluded.forEach(s=>excluded.add(s));
      $("term").value=d.term;
      if (back && d.value && id!==d.list) id="";
      analyse(true);
    }
  }
  $("out").setAttribute("aria-pressed",String(!back));
  $("back").setAttribute("aria-pressed",String(back));
  $("private").hidden=!back;
  $("options").hidden=back;
  $("manual").hidden=back;
  $("heading").textContent=back ? "KI-Antwort" : "Original";
  $("resultTitle").textContent=back ? "Mit Originalwerten" : "KI-Fassung";
  $("run").textContent=back ? "Angaben einsetzen" : "KI-Fassung erstellen";
  $("guide").textContent=back ? "Wähle die passende Liste. Die Reihenfolge darf sich ändern. Entfernte Einträge bleiben weg." :
    "Markiere Namen im Original oder wähle ganze Spalten. Prüfe vor dem Teilen alle Zeilen. Die private Zuordnung enthält die Originale im Klartext.";
  document.querySelector(".sample").classList.toggle("reverse",back);
  if (back) chooser.value=lists.has(id) ? id : "";
  hideResult();
  (input.hidden ? $("originalGrid") : input).focus();
}
$("out").onclick=()=>{if(back) changeMode(false);};
$("back").onclick=()=>{if(!back) changeMode(true,active?.id);};
$("continue").onclick=()=>changeMode(true,active.id);
$("clear").onclick=()=>{clearInput();input.focus();};
input.oninput=e=>{
  cancelImport();
  if (sheets) $("sheet").value=String(loadedSheet);
  importedTableText=null;
  version++;
  hideResult();
  if (!input.value || input.value.includes("\t")) table.checked=input.value.includes("\t");
  const pasted=e.inputType==="insertFromPaste" || e.inputType==="insertFromDrop";
  if (!input.value || (pasted && e.data && e.data.length===input.value.length)) resetOptions();
  clearTimeout(delay);
  delay=setTimeout(()=>analyse(pasted),200);
};
$("table").onchange=$("header").onchange=$("delimiter").onchange=()=>{columns=[];analyse(true);};
input.onselect=()=>{
  if (back) return;
  const s=input.value.slice(input.selectionStart,input.selectionEnd).trim();
  if (s && !/[\t\n]/.test(s)) $("term").value=s;
};
function add() {
  if (delay) analyse();
  const s=$("term").value.trim();
  if (!s || !input.value.includes(s)) return say("Markiere eine Angabe im Original oder gib sie exakt ein.",true);
  hideResult();
  excluded.delete(s);
  selected.set(s,$("type").value);
  found.set(s,$("type").value);
  page=Math.floor([...found.keys()].indexOf(s)/10);
  listChoices();
  $("term").value="";
}
$("add").onclick=add;
$("term").onkeydown=e=>{if(e.key==="Enter") add();};

function showSheet(index,{rows:values,missing}) {
  loadedSheet=index;
  $("sheet").value=String(index);
  resetOptions();
  table.checked=true;
  importedTableText=asText(values,true);
  input.value=importedTableText;
  $("importNote").textContent="Nur sichtbare Zellwerte dieses Blatts. Formeln und Formatierung werden nicht übertragen."+
    (missing ? " "+missing+" Formeln ohne gespeicherten Wert sind leer." : "");
  analyse(true);
}
$("sheet").onchange=async()=>{
  const index=Number($("sheet").value);
  const job=beginImport();
  try {
    const source=await sheets[index].read(job.signal);
    if (!finishImport(job)) return;
    showSheet(index,source);
  } catch(e) {
    if (job.signal.aborted || (importJob && importJob!==job)) return;
    finishImport(job);
    $("sheet").value=String(loadedSheet);
    say(e.message,true);
  }
};
async function load(file, asList=false) {
  if (!file) return;
  const job=beginImport();
  let current=++version;
  const name=file.name.toLowerCase();
  try {
    if (file.size>12_000_000) throw Error("Datei zu gross. Verwende einen kleineren Ausschnitt.");
    if (asList || name.endsWith(".mkw-liste") || name.endsWith(".json")) {
      const list=validate(JSON.parse(await file.text()));
      if (current!==version || importJob!==job) return;
      if (lists.has(list.id) && JSON.stringify(lists.get(list.id))!==JSON.stringify(list))
        throw Error("Eine andere Liste hat dieselbe Kennung. Die vorhandene Zuordnung bleibt erhalten.");
      const stored=save(list);
      finishImport(job);
      changeMode(true,list.id);
      chooser.value=list.id;
      say(stored ? "Private Zuordnung geöffnet." : "Nur in diesem Tab verfügbar. Bewahre die Datei auf.",!stored);
      return;
    }
    if (!/\.(xlsx|docx|csv|tsv|txt)$/.test(name)) throw Error("Nutze XLSX, DOCX, CSV, TSV oder TXT. Google Docs kannst du als DOCX herunterladen oder direkt einfügen.");
    const source=/\.(xlsx|docx)$/.test(name) ? await openOffice(file,job.signal) : {text:await file.text()};
    if (current!==version || importJob!==job) return;
    if (source.sheets && !source.sheets.length) throw Error("Die Datei enthält kein sichtbares Tabellenblatt.");
    const firstSheet=source.sheets ? await source.sheets[0].read(job.signal) : null;
    if (current!==version || !finishImport(job)) return;
    clearInput();
    current=version;
    if (source.sheets) {
      sheets=source.sheets;
      $("sheet").replaceChildren(...sheets.map((s,i)=>new Option(s.name,String(i))));
      $("chooseSheet").hidden=sheets.length<2;
      showSheet(0,firstSheet);
    } else {
      input.value=source.text;
      table.checked=/\.(csv|tsv)$/.test(name) || (input.value.includes("\t") && !name.endsWith(".docx"));
      if (table.checked) importedTableText=source.text;
      if (name.endsWith(".csv")) $("delimiter").value=detectCsvDelimiter(source.text);
      if (name.endsWith(".docx")) $("importNote").textContent="Nur Haupttext und Tabellen als Text. Bilder, Formatierungen und Kommentare entfallen.";
      analyse(true);
    }
    const id=name.match(/^ki-([0-9a-f]{8})\b/)?.[1];
    if (back && id) {
      const matches=[...lists.keys()].filter(k=>k.startsWith(id));
      chooser.value=matches.length===1 ? matches[0] : "";
    }
  } catch(e) {
    if (current===version && (finishImport(job) || (!importJob && !job.signal.aborted))) say(asList || e instanceof SyntaxError ? "Diese Zuordnungsdatei ist ungültig." :
      "Datei konnte nicht gelesen werden. Verwende eine ungeschützte Datei oder füge den Inhalt direkt ein. "+e.message,true);
  }
}
$("open").onclick=()=>$("file").click();
for (const id of ["file","mapFile"]) $(id).onchange=()=>{
  const file=$(id).files[0]; $(id).value=""; void load(file,id==="mapFile");
};
document.addEventListener("dragover",e=>{
  if (!e.dataTransfer.types.includes("Files")) return;
  e.preventDefault();input.classList.add("drag");
});
document.addEventListener("dragleave",e=>{if (!e.relatedTarget) input.classList.remove("drag");});
document.addEventListener("drop",e=>{
  input.classList.remove("drag");
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  if (e.dataTransfer.files.length!==1) return say("Bitte nur eine Datei auf einmal einfügen.",true);
  void load(e.dataTransfer.files[0]);
});

$("run").onclick=()=>{
  if (importJob) return;
  if (delay) analyse();
  hideResult();
  try {
    parse();
    if (back) {
      active=lists.get(chooser.value);
      if (!active) throw Error("Wähle die private Zuordnung zur KI-Fassung.");
      const legacy=active.format==="MKW-Privat-1";
      if (legacy && !confirm("Diese ältere Liste enthält keine eindeutige Kennung in den Kürzeln. Stammen die Kürzel sicher aus genau dieser Liste ("+keyFor(active)+")?")) return;
      const restored=restore(rows,active,{allowLegacy:legacy});
      $("missing").hidden=!restored.unused.length;
      $("unused").textContent=restored.unused.join(", ");
      output=restored.output;
      $("report").textContent=restored.hits+" Treffer · Liste "+keyFor(active);
      const unused=restored.unused.length;
      $("warning").toggleAttribute("data-alert",!restored.hits || restored.unknown.length>0);
      $("warning").textContent=[
        !restored.hits ? "Keine passenden Kürzel. Die Antwort bleibt unverändert. Prüfe die Liste." : "",
        unused ? unused+" Kürzel fehlen in der Antwort. Entfernte Inhalte bleiben weg." : "",
        restored.unknown.length ? "Unbekannte Kürzel bleiben unverändert: "+restored.unknown.slice(0,8).join(", ") : "",
      ].filter(Boolean).join(" ");
    } else {
      const result=separate(rows,table.checked ? columns : [],table.checked && $("header").checked,selected);
      active=validate({format:"MKW-Privat-2",entries:result.entries,id:result.id,created:Date.now()});
      output=result.output;
      const stored=save(active);
      $("report").textContent=result.entries.length+" Kürzel · Liste "+keyFor(active)+(stored ? " im Browser gespeichert" : " nur in diesem Tab");
      $("warning").removeAttribute("data-alert");
      $("warning").textContent="Prüfe vor dem Teilen alle Angaben. Die KI muss die Kürzel unverändert lassen. Die private Zuordnung enthält die Originalwerte im Klartext.";
      if (!stored) say("Speicher voll oder deaktiviert. Sichere die Liste jetzt unter «Zuordnungen».",true);
    }
    $("continue").hidden=back;
    $("result").value=asText(output,table.checked);
    if (table.checked) tables.output(output);
    $("download").textContent=table.checked ? "Excel (.xlsx)" : "Word (.docx)";
    $("empty").hidden=true;
    $("output").hidden=false;
    if (matchMedia("(max-width:880px)").matches) $("output").scrollIntoView({block:"start"});
    else if (!$("originalGrid").hidden) document.querySelector(".work").scrollIntoView({block:"start"});
  } catch (e) { say(e.message,true); }
};
function filename() { return (back ? "Original-" : "KI-")+keyFor(active); }
$("download").onclick=async()=>{
  if (!output || exportJob) return;
  const job=new AbortController(), excel=table.checked, values=output;
  const name=filename()+(excel?".xlsx":".docx");
  exportJob=job;
  $("download").disabled=true;
  $("download").textContent="Export wird erstellt …";
  try {
    const file=await officeFile(values,excel,job.signal);
    if (exportJob!==job || output!==values) return;
    download(file,name);
  } catch(e) {
    if (exportJob===job) say(e.message,true);
  } finally {
    if (exportJob===job) {
      exportJob=null;
      $("download").disabled=false;
      $("download").textContent=excel ? "Excel (.xlsx)" : "Word (.docx)";
    }
  }
};
$("txt").onclick=()=>download(new Blob([asText(output,table.checked)],{type:"text/plain;charset=utf-8"}),filename()+".txt");
$("copy").onclick=async()=>{
  if (table.checked && output.some(row=>row.some(cell=>/^\s*[=+@-]/.test(cell))) &&
      !confirm("Einige Werte könnten beim Einfügen in Excel als Formel gelten. Der Excel-Download speichert sie als Text. Trotzdem kopieren?")) return;
  try {await navigator.clipboard.writeText(asText(output,table.checked));say(back?"Originalwerte kopiert.":"KI-Fassung kopiert.");}
  catch {tables.reveal();$("result").select();say("Der Text ist markiert. Kopiere ihn mit ⌘C oder Strg+C.",true);}
};
