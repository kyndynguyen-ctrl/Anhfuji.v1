import * as pdfjsLib from "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs";
pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";

// Các dạng mã lỗi phổ biến trong service manual Ricoh / AP / DC-V / DC-V C series
const CODE_RE = /^(?:\d{3}-\d{3}|\d{3}-xxx|OF-\d{2,3}|SC\d{3}(?:-\d{2})?|E\d{3,4}(?:-\d{4})?|C-?\d{4}|F\d{3,4}|U\d{3,4})$/i;
const CODE_IN_TEXT = /\b(\d{3}-\d{3}|\d{3}-xxx|OF-\d{2,3}|SC\d{3}(?:-\d{2})?|E\d{3,4}(?:-\d{4})?|C-?\d{4}|F\d{3,4}|U\d{3,4})\b/i;

const normalizeSpace = s => String(s || "").replace(/\s+/g, " ").trim();

function inferModel(filename, firstPageText = "") {
  const text = (filename + " " + firstPageText).toUpperCase();
  if (/C2263|C2265/.test(text)) return "DC-V C2263 / C2265";
  if (/5570|4570/.test(text)) return "AP 5570 / 4570";
  if (/4070|5070/.test(text)) return "AP/DC-V 4070 / 5070";
  if (/5070|DP5105/.test(text)) return "AP/DC-V 5070";
  if (/3065|3060|2060/.test(text)) return "AP/DC-V 3065 / 3060 / 2060";
  if (/IM\s*C|IMC/.test(text)) return "IM C Series";
  if (/MP\s*C|MPC/.test(text)) return "MP C Series";
  return filename.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() || "Chưa phân loại";
}

function groupByRows(items, tolerance = 3.5) {
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > tolerance) return b.y - a.y;
    return a.x - b.x;
  });
  const rows = [];
  for (const item of sorted) {
    let row = rows.find(r => Math.abs(r.y - item.y) <= tolerance);
    if (!row) {
      row = { y: item.y, items: [] };
      rows.push(row);
    }
    row.items.push(item);
  }
  return rows.map(r => r.items.sort((a, b) => a.x - b.x));
}

function rowText(row) {
  return normalizeSpace(row.map(x => x.str).join(" "));
}

// Dòng mục lục (TOC): có nhiều dấu chấm hoặc kết thúc bằng số trang
function isTocLine(text) {
  if (/\.{4,}/.test(text)) return true;                    // ........ 
  if (/\s+\d{1,4}\s*$/.test(text) && text.length > 40) return true; // kết thúc bằng số trang
  if (/^\d{1,4}\s+\d{3}-\d{3}/.test(text)) return true;    // "345 024-965 ..."
  // Dòng toàn số / version / chapter
  if (/^(version|chapter|chương|mục lục|contents|index|toc)\b/i.test(text)) return true;
  // Nhiều số liên tiếp kiểu "345 346 347 348"
  if ((text.match(/\b\d{3}\b/g) || []).length >= 6) return true;
  return false;
}

const CAUSE_HEADERS = /^(cause|nguyên\s*nhân|detection|possible\s*cause|symptom|error\s*description)/i;
const REMEDY_HEADERS = /^(remedy|action|procedure|solution|khắc\s*phục|corrective\s*action|how\s*to|countermeasure|repair|check\s*point)/i;
const SKIP_HEADERS = /^(fip|chain|page|table|figure|note|warning|caution|see\s+also|version)/i;

function cleanDescription(desc) {
  if (!desc) return "";
  // Bỏ phần dots + số trang kiểu TOC
  desc = desc.replace(/\.{3,}.*$/, "").trim();
  desc = desc.replace(/\s+\d{1,4}\s*$/, "").trim();
  // Bỏ chuỗi số trang dài
  desc = desc.replace(/(\s*\d{3}\s*){4,}/g, " ").trim();
  // Bỏ "Version x.x ..."
  desc = desc.replace(/\bVersion\s*[\d.]+\b.*$/i, "").trim();
  return normalizeSpace(desc);
}

function parseRows(rows, model, sourceId, pageNo) {
  const found = [];
  let chain = "";
  let current = null;
  let section = "desc";

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const text = rowText(row);
    if (!text || text.length < 2) continue;

    // Bỏ qua dòng TOC / rác
    if (isTocLine(text)) continue;

    const chainMatch = text.match(/\bCHAIN\s*(\d{1,3})\b/i);
    if (chainMatch) {
      chain = chainMatch[1].padStart(2, "0");
    }

    if (SKIP_HEADERS.test(text) && text.length < 50) continue;

    const tokens = row.map(t => normalizeSpace(t.str)).filter(Boolean);
    let code = "";
    let description = "";

    // Ưu tiên tìm mã lỗi ở đầu dòng hoặc gần đầu
    const codeIndex = tokens.findIndex(t => CODE_RE.test(t));
    if (codeIndex >= 0 && codeIndex <= 2) {
      code = tokens[codeIndex].toUpperCase();
      description = cleanDescription(tokens.slice(codeIndex + 1).join(" "));
    } else {
      // Regex toàn dòng
      const match = text.match(CODE_IN_TEXT);
      if (match) {
        const fullMatch = text.match(new RegExp(`(?:^|\\s)(${match[1]})\\s+(.+)`, "i"));
        if (fullMatch) {
          code = fullMatch[1].toUpperCase();
          description = cleanDescription(fullMatch[2]);
        }
      }
    }

    // Chỉ nhận mã lỗi nếu description có ý nghĩa (không phải toàn số)
    const descOk = description &&
      description.length >= 4 &&
      !/^\d+([\s,.-]*\d+)*$/.test(description) &&
      !/^FIP$/i.test(description) &&
      !/^CHAIN/i.test(description) &&
      (description.match(/[a-zA-ZÀ-ỹ]/g) || []).length >= 3;

    if (code && descOk) {
      if (current) found.push(current);

      current = {
        id: `${sourceId}:${pageNo}:${code}:${found.length}`,
        sourceId,
        model,
        code,
        description,
        cause: "",
        remedy: "",
        chain,
        page: pageNo,
        _score: 0   // dùng để chọn bản tốt nhất
      };
      section = "desc";
      continue;
    }

    if (!current) continue;

    // Chuyển section
    if (CAUSE_HEADERS.test(text)) {
      section = "cause";
      if (text.length < 30) continue;
    } else if (REMEDY_HEADERS.test(text)) {
      section = "remedy";
      if (text.length < 30) continue;
    }

    if (section === "cause") {
      if (current.cause.length < 1200) {
        current.cause = normalizeSpace(current.cause + " " + text);
        current._score += 10;
      }
    } else if (section === "remedy") {
      if (current.remedy.length < 1500) {
        current.remedy = normalizeSpace(current.remedy + " " + text);
        current._score += 20; // có remedy → điểm cao
      }
    } else {
      // Mở rộng description nếu còn ngắn và không phải rác
      if (current.description.length < 120 && !isTocLine(text) && /[a-zA-Z]/.test(text)) {
        const extra = cleanDescription(text);
        if (extra.length > 3) {
          current.description = normalizeSpace(current.description + " " + extra);
        }
      } else if (current.cause.length < 600 && !isTocLine(text)) {
        current.cause = normalizeSpace(current.cause + " " + text);
        section = "cause";
      }
    }
  }

  if (current) found.push(current);

  for (const item of found) {
    if (!item.cause || item.cause.length < 8) {
      item.cause = item.description;
    }
    if (!item.remedy || item.remedy.length < 8) {
      item.remedy = "Chưa tách được bước xử lý riêng từ PDF. Vui lòng mở trang " + item.page + " của file nguồn để xem chi tiết.";
      item._score = (item._score || 0) - 5;
    } else {
      item._score = (item._score || 0) + 50;
    }
    // Làm sạch
    item.cause = item.cause.replace(/\s{2,}/g, " ").trim();
    item.remedy = item.remedy.replace(/\s{2,}/g, " ").trim();
    item.description = cleanDescription(item.description);
    delete item._score; // sẽ tính lại ở bước unique
  }

  return found;
}

export async function parsePDF(file, onProgress = () => {}) {
  const data = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const sourceId = `${file.name}:${file.size}:${file.lastModified}`;
  const records = [];
  let firstText = "";
  let totalChars = 0;

  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    const items = content.items
      .filter(x => typeof x.str === "string" && x.str.trim())
      .map(x => ({
        str: x.str,
        x: x.transform[4],
        y: x.transform[5],
        width: x.width || 0
      }));

    const pageStr = items.map(x => x.str).join(" ");
    totalChars += pageStr.length;
    if (pageNo === 1) firstText = pageStr;

    const rows = groupByRows(items);
    const pageRecords = parseRows(rows, inferModel(file.name, firstText), sourceId, pageNo);

    // Gán điểm tạm để chọn bản tốt
    for (const r of pageRecords) {
      r._score = 0;
      if (r.remedy && !r.remedy.startsWith("Chưa tách")) r._score += 100;
      if (r.cause && r.cause !== r.description && r.cause.length > 20) r._score += 40;
      if (r.description && r.description.length >= 10 && /[a-zA-Z]/.test(r.description)) r._score += 20;
      // Phạt nếu description toàn số / version
      if (/version|^\d+([\s.-]*\d+)*$/i.test(r.description)) r._score -= 50;
    }

    records.push(...pageRecords);
    onProgress(pageNo, pdf.numPages);
  }

  if (totalChars < 40) {
    throw new Error(`File "${file.name}" là bản scan dạng hình ảnh (không có dữ liệu text). Vui lòng dùng file PDF đã OCR.`);
  }

  const model = inferModel(file.name, firstText);
  records.forEach(r => { r.model = model; });

  // Giữ bản tốt nhất cho mỗi mã lỗi
  const unique = new Map();
  for (const r of records) {
    const key = r.code + "|" + r.model;
    const existing = unique.get(key);
    if (!existing || (r._score > existing._score) ||
        (r._score === existing._score && r.remedy.length > existing.remedy.length)) {
      unique.set(key, r);
    }
  }

  const finalRecords = [...unique.values()].map(r => {
    delete r._score;
    return r;
  });

  return {
    records: finalRecords,
    source: {
      id: sourceId,
      name: file.name,
      model,
      pages: pdf.numPages,
      importedAt: Date.now(),
      count: finalRecords.length
    }
  };
}
