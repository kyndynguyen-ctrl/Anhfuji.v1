import * as pdfjsLib from "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs";
pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs";

// Các dạng mã lỗi phổ biến trong service manual Ricoh / AP / DC-V
const CODE_RE = /^(?:\d{3}-\d{3}|\d{3}-xxx|OF-\d{2,3}|SC\d{3}(?:-\d{2})?|E\d{3,4}(?:-\d{4})?|C-?\d{4}|F\d{3,4}|U\d{3,4})$/i;

const normalizeSpace = s => String(s || "").replace(/\s+/g, " ").trim();

function inferModel(filename, firstPageText = "") {
  const text = (filename + " " + firstPageText).toUpperCase();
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

// Nhận diện tiêu đề section
const CAUSE_HEADERS = /^(cause|nguyên\s*nhân|detection|possible\s*cause|symptom)/i;
const REMEDY_HEADERS = /^(remedy|action|procedure|solution|khắc\s*phục|corrective\s*action|how\s*to|countermeasure|repair)/i;
const SKIP_HEADERS = /^(fip|chain|page|table|figure|note|warning|caution|see\s+also)/i;

function parseRows(rows, model, sourceId, pageNo) {
  const found = [];
  let chain = "";
  let current = null;
  let section = "desc"; // desc | cause | remedy

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const text = rowText(row);
    if (!text || text.length < 2) continue;

    // Cập nhật CHAIN nếu có
    const chainMatch = text.match(/\bCHAIN\s*(\d{1,3})\b/i);
    if (chainMatch) {
      chain = chainMatch[1].padStart(2, "0");
    }

    // Bỏ qua dòng tiêu đề vô nghĩa
    if (SKIP_HEADERS.test(text) && text.length < 40) continue;

    const tokens = row.map(t => normalizeSpace(t.str)).filter(Boolean);
    let code = "";
    let description = "";

    // Tìm mã lỗi trong token
    const codeIndex = tokens.findIndex(t => CODE_RE.test(t));
    if (codeIndex >= 0) {
      code = tokens[codeIndex].toUpperCase();
      description = normalizeSpace(tokens.slice(codeIndex + 1).join(" "));
    } else {
      // Fallback regex toàn dòng
      const match = text.match(/^(\d{3}-\d{3}|\d{3}-xxx|OF-\d{2,3}|SC\d{3}(?:-\d{2})?|E\d{3,4}(?:-\d{4})?|C-?\d{4}|F\d{3,4}|U\d{3,4})\s+(.+)/i);
      if (match) {
        code = match[1].toUpperCase();
        description = normalizeSpace(match[2]);
      }
    }

    // Phát hiện mã lỗi mới → lưu record cũ và bắt đầu record mới
    if (code && description && description.length >= 3 && !/^FIP$/i.test(description) && !/^CHAIN/i.test(description)) {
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
        page: pageNo
      };
      section = "desc";
      continue;
    }

    if (!current) continue;

    // Chuyển section theo tiêu đề
    if (CAUSE_HEADERS.test(text)) {
      section = "cause";
      // Nếu dòng chỉ là tiêu đề thì bỏ qua nội dung tiêu đề
      if (text.length < 25) continue;
    } else if (REMEDY_HEADERS.test(text)) {
      section = "remedy";
      if (text.length < 25) continue;
    }

    // Ghi nội dung vào section hiện tại
    if (section === "cause") {
      if (current.cause.length < 1200) {
        current.cause = normalizeSpace(current.cause + " " + text);
      }
    } else if (section === "remedy") {
      if (current.remedy.length < 1500) {
        current.remedy = normalizeSpace(current.remedy + " " + text);
      }
    } else {
      // Vẫn đang ở mô tả → mở rộng description hoặc chuyển sang cause nếu đủ dài
      if (current.description.length < 400) {
        current.description = normalizeSpace(current.description + " " + text);
      } else if (current.cause.length < 900) {
        // Sau mô tả dài thì coi phần tiếp theo là nguyên nhân
        current.cause = normalizeSpace(current.cause + " " + text);
        section = "cause";
      }
    }
  }

  if (current) found.push(current);

  // Hậu xử lý: đảm bảo luôn có cause & remedy hợp lý
  for (const item of found) {
    if (!item.cause || item.cause.length < 8) {
      item.cause = item.description;
    }
    if (!item.remedy || item.remedy.length < 8) {
      item.remedy = "Chưa tách được bước xử lý riêng từ PDF. Vui lòng mở trang " + item.page + " của file nguồn để xem chi tiết.";
    }
    // Làm sạch chuỗi
    item.cause = item.cause.replace(/\s{2,}/g, " ").trim();
    item.remedy = item.remedy.replace(/\s{2,}/g, " ").trim();
    item.description = item.description.replace(/\s{2,}/g, " ").trim();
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
    records.push(...parseRows(rows, inferModel(file.name, firstText), sourceId, pageNo));
    onProgress(pageNo, pdf.numPages);
  }

  if (totalChars < 40) {
    throw new Error(`File "${file.name}" là bản scan dạng hình ảnh (không có dữ liệu text). Vui lòng dùng file PDF đã OCR.`);
  }

  const model = inferModel(file.name, firstText);
  records.forEach(r => { r.model = model; });

  // Loại bỏ trùng lặp code trong cùng source (giữ bản có remedy đầy đủ hơn)
  const unique = new Map();
  for (const r of records) {
    const key = r.code + "|" + r.model;
    const existing = unique.get(key);
    if (!existing || (r.remedy.length > existing.remedy.length && !r.remedy.startsWith("Chưa tách"))) {
      unique.set(key, r);
    }
  }

  return {
    records: [...unique.values()],
    source: {
      id: sourceId,
      name: file.name,
      model,
      pages: pdf.numPages,
      importedAt: Date.now(),
      count: unique.size
    }
  };
}
