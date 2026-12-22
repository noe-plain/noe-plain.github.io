// Only the visible page is mounted. Copy and download always use the complete data.
export function bindTables({ input, result, columns, onTerm }) {
  const byId = id => document.getElementById(id);
  const inputGrid = byId("originalGrid"), outputGrid = byId("outputGrid");
  const views = byId("views"), pager = byId("pager");
  let index = 0, size = 20, width = 0, source, response, header, choose, text = false;
  const start = () => Number(header) + index*size;
  function render(root, rows, original) {
    root.replaceChildren();
    if (!rows || !source || text) return;
    const table = document.createElement("table");
    table.setAttribute("aria-labelledby",original ? "heading" : "resultTitle");
    const heading = table.createTHead().insertRow();
    const th = (row, value, scope="col") => {
      const cell = document.createElement("th");
      cell.scope = scope;
      cell.textContent = value;
      row.append(cell);
      return cell;
    };
    th(heading,"#");
    for (let j=0; j<width; j++) {
      const title = (header && rows[0][j]) || "Spalte "+(j+1);
      const cell = th(heading,title);
      if (original && choose) {
        const control = columns.children[j].querySelector("input");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = title;
        button.setAttribute("aria-label","Spalte "+title+" ersetzen");
        button.setAttribute("aria-pressed",String(control.checked));
        button.onclick = () => control.click();
        cell.replaceChildren(button);
      }
    }
    const body = table.createTBody();
    for (let i=start(); i<Math.min(rows.length,start()+size); i++) {
      const row = body.insertRow();
      th(row, String(i+1),"row");
      for (let j=0;j<width;j++) row.insertCell().textContent = rows[i][j] ?? "";
    }
    root.append(table);
  }
  function show() {
    const grid = !!source && !text;
    views.hidden = !source;
    input.hidden = grid;
    inputGrid.hidden = !grid;
    result.hidden = grid;
    outputGrid.hidden = !grid || !response;
    byId("asGrid").setAttribute("aria-pressed",String(grid));
    byId("asText").setAttribute("aria-pressed",String(!grid));
    pager.hidden = !grid || source.length<=size+Number(header);
    if (!pager.hidden) {
      byId("prevRows").disabled = index===0;
      byId("nextRows").disabled = start()+size>=source.length;
      byId("range").textContent = (start()+1)+"–"+Math.min(source.length,start()+size)+" von "+source.length;
    }
    render(inputGrid,source,true);
    render(outputGrid,response,false);
  }
  byId("asGrid").onclick = () => { text=false; show(); };
  byId("asText").onclick = () => { text=true; show(); input.focus(); };
  byId("prevRows").onclick = () => { index--; show(); };
  byId("nextRows").onclick = () => { index++; show(); };
  for (const root of [inputGrid,outputGrid]) {
    const other = root === inputGrid ? outputGrid : inputGrid;
    root.onscroll = () => {
      if (!other.hidden && other.scrollLeft!==root.scrollLeft) other.scrollLeft = root.scrollLeft;
    };
  }
  inputGrid.onmouseup = () => {
    if (choose) onTerm(window.getSelection()?.toString().trim());
  };
  return {
    set(rows, count, titles, selectable, reset) {
      index = 0;
      source=rows; response=null; width=count;
      header=titles && rows?.length>1;
      choose=selectable;
      if (reset) text=false;
      size=Math.max(2,Math.min(10,Math.floor(1024/Math.max(1,width))));
      show();
    },
    setColumn(j, checked) {
      inputGrid.querySelectorAll("button")[j]?.setAttribute("aria-pressed",String(checked));
    },
    output(rows) {
      response=rows;
      outputGrid.hidden=!source || text || !rows;
      render(outputGrid,rows,false);
      outputGrid.scrollLeft=inputGrid.scrollLeft;
    },
    reveal() { text=true; show(); },
  };
}
