# Tra cứu mã lỗi PDF (PWA)

Ứng dụng HTML/CSS/JavaScript thuần, chạy trên GitHub Pages.  
PDF được đọc ngay trên trình duyệt bằng PDF.js; các bản ghi trích xuất được lưu trong IndexedDB và **tự động dịch sang Tiếng Việt**.

## Tính năng chính

- Nhập nhiều file PDF service manual cùng lúc
- Tự động nhận diện model (AP 5570/4570, 4070/5070, DC-V C2263/C2265…)
- Trích xuất mã lỗi + mô tả + nguyên nhân + cách khắc phục
- **Bỏ qua trang mục lục (TOC)** để lấy đúng nội dung lỗi
- Kết quả **mặc định tiếng Việt** (dịch on-demand, cache trong IndexedDB)
- Có nút xem bản gốc tiếng Anh
- Hoạt động ngoại tuyến sau lần tải đầu (Service Worker)

## Cấu trúc thư mục

```
├── index.html
├── manifest.json
├── sw.js
├── LICENSE
├── README.md
├── css/
│   └── style.css
├── js/
│   ├── app.js
│   ├── pdfParser.js
│   ├── searchEngine.js
│   └── storage.js
└── icons/
    ├── icon-192.png
    └── icon-512.png
```

## Chạy trên máy

```bash
python -m http.server 8080
# mở http://localhost:8080
```

## Đưa lên GitHub Pages

1. Tạo repository GitHub mới.
2. Upload **toàn bộ** file/thư mục lên nhánh `main` (đúng cấu trúc trên, không bọc thêm folder).
3. **Settings → Pages** → Deploy from branch `main` → folder `/ (root)` → Save.
4. Đợi 1–2 phút rồi mở URL.

## License

MIT License — xem file [LICENSE](./LICENSE).
