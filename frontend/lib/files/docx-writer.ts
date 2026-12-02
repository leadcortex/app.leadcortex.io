// frontend/lib/files/docx-writer.ts
// Écrit un vrai fichier Word (.docx) à partir d'un document HTML modifiable :
// paragraphes, titres, listes, alignement, gras, italique, souligné, barré, couleur,
// surlignage, taille et police. Les styles sont lus tels qu'ils s'affichent.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function hex(color: string): string | null {
  const m = color.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/);
  if (!m) return null;
  if (m[4] !== undefined && Number(m[4]) === 0) return null;
  return [m[1], m[2], m[3]]
    .map((v) => Number(v).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

const BLOCK = new Set([
  "block",
  "list-item",
  "flex",
  "grid",
  "table",
  "table-row",
  "table-cell",
  "flow-root",
]);

function isBlock(el: Element) {
  const tag = el.tagName.toLowerCase();
  if (
    [
      "p",
      "div",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "li",
      "ul",
      "ol",
      "blockquote",
      "section",
      "article",
      "header",
      "footer",
      "table",
      "tr",
      "td",
      "th",
      "tbody",
      "thead",
    ].includes(tag)
  )
    return true;
  return BLOCK.has(getComputedStyle(el).display);
}

function runProps(node: Node, block: Element) {
  const el = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement) as Element;
  const cs = getComputedStyle(el);
  let underline = false;
  let strike = false;
  let highlight: string | null = null;
  for (let cur: Element | null = el; cur && cur !== block.parentElement; cur = cur.parentElement) {
    const s = getComputedStyle(cur);
    const deco = s.textDecorationLine || s.textDecoration;
    if (deco.includes("underline")) underline = true;
    if (deco.includes("line-through")) strike = true;
    if (!highlight && cur !== block) highlight = hex(s.backgroundColor);
    if (cur === block) break;
  }
  const props: string[] = [];
  const font = cs.fontFamily.split(",")[0]?.replace(/["']/g, "").trim();
  if (font) props.push(`<w:rFonts w:ascii="${esc(font)}" w:hAnsi="${esc(font)}"/>`);
  if (Number(cs.fontWeight) >= 600 || cs.fontWeight === "bold") props.push("<w:b/>");
  if (cs.fontStyle === "italic") props.push("<w:i/>");
  if (strike) props.push("<w:strike/>");
  const color = hex(cs.color);
  if (color && color !== "000000") props.push(`<w:color w:val="${color}"/>`);
  const size = Math.round(parseFloat(cs.fontSize) * 0.75 * 2);
  if (size) props.push(`<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`);
  if (underline) props.push(`<w:u w:val="single"/>`);
  if (highlight) props.push(`<w:shd w:val="clear" w:color="auto" w:fill="${highlight}"/>`);
  return props.length ? `<w:rPr>${props.join("")}</w:rPr>` : "";
}

function paragraph(block: Element, runs: string, listIndex: Map<Element, number>) {
  const cs = getComputedStyle(block);
  const tag = block.tagName.toLowerCase();
  const pPr: string[] = [];
  const heading = /^h([1-3])$/.exec(tag) ?? /heading([1-3])/i.exec(block.className);
  if (heading) pPr.push(`<w:pStyle w:val="Heading${heading[1]}"/>`);
  const align = { center: "center", right: "right", end: "right", justify: "both" }[cs.textAlign];
  if (align) pPr.push(`<w:jc w:val="${align}"/>`);
  let prefix = "";
  if (tag === "li") {
    const list = block.parentElement;
    const depth = Math.max(0, ancestors(block, "ul,ol") - 1);
    if (list?.tagName.toLowerCase() === "ol") {
      const n = (listIndex.get(list) ?? 0) + 1;
      listIndex.set(list, n);
      prefix = `${n}. `;
    } else prefix = "• ";
    pPr.push(`<w:ind w:left="${720 * (depth + 1)}" w:hanging="360"/>`);
  } else {
    const indent = parseFloat(cs.marginLeft) + parseFloat(cs.paddingLeft);
    if (tag === "blockquote" || indent > 24)
      pPr.push(`<w:ind w:left="${Math.round(Math.max(indent, 30) * 15)}"/>`);
  }
  const prefixRun = prefix
    ? `<w:r>${runProps(block, block)}<w:t xml:space="preserve">${prefix}</w:t></w:r>`
    : "";
  return `<w:p>${pPr.length ? `<w:pPr>${pPr.join("")}</w:pPr>` : ""}${prefixRun}${runs}</w:p>`;
}

function ancestors(el: Element, selector: string) {
  let n = 0;
  for (let cur = el.parentElement; cur; cur = cur.parentElement) if (cur.matches(selector)) n++;
  return n;
}

/** Transforme le contenu des éléments modifiables en paragraphes Word. */
export function htmlToWordBody(roots: Element[]): string {
  const out: string[] = [];
  const listIndex = new Map<Element, number>();

  const walk = (container: Element) => {
    let runs = "";
    let hasText = false;
    const pre = getComputedStyle(container).whiteSpace.startsWith("pre");
    const flush = () => {
      if (runs && hasText) out.push(paragraph(container, runs, listIndex));
      runs = "";
      hasText = false;
    };
    const inline = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = pre ? (node.textContent ?? "") : (node.textContent ?? "").replace(/\s+/g, " ");
        if (text.trim()) hasText = true;
        if (text)
          runs += `<w:r>${runProps(node, container)}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (["style", "script", "img", "svg"].includes(tag)) return;
      if (tag === "br") {
        runs += "<w:r><w:br/></w:r>";
        hasText = true;
        return;
      }
      if (isBlock(el)) {
        flush();
        walk(el);
        return;
      }
      el.childNodes.forEach(inline);
    };
    container.childNodes.forEach(inline);
    flush();
  };
  roots.forEach(walk);
  return out.join("") || "<w:p/>";
}

export async function buildDocx(bodyXml: string): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  const style = (id: string, name: string, size: number) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${Number(id.slice(-1)) - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  zip.file(
    "word/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style("Heading1", "heading 1", 36)}${style("Heading2", "heading 2", 30)}${style("Heading3", "heading 3", 26)}</w:styles>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyXml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417"/></w:sectPr></w:body></w:document>`,
  );
  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}
