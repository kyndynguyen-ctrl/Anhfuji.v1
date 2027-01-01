# Tra cứu mã lỗi PDF (PWA)

Ứng dụng HTML/CSS/JavaScript thuần, chạy trên GitHub Pages.  
PDF được đọc ngay trên trình duyệt bằng PDF.js; các bản ghi trích xuất được lưu trong IndexedDB và **tự động dịch sang Tiếng Việt**.

## Tính năng chính

- Nhập nhiều file PDF service manual cùng lúc
- Tự động nhận diện model (AP 5570/4570, 4070/5070, 3065…)
- Trích xuất mã lỗi + mô tả + nguyên nhân + cách khắc phục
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

Do ES Modules và Service Worker cần HTTP(S), **không** mở `index.html` bằng `file://`.

```bash
python -m http.server 8080
# rồi mở http://localhost:8080
```

Hoặc dùng VS Code + extension Live Server.

## Đưa lên GitHub Pages

1. Tạo repository GitHub mới.
2. Đưa **toàn bộ** file/thư mục ở trên lên nhánh `main` (giữ đúng cấu trúc).
3. Vào **Settings → Pages**.
4. Source: **Deploy from a branch** → branch `main` → folder `/ (root)` → Save.
5. Đợi 1–2 phút rồi mở URL dạng `https://<user>.github.io/<repo>/`.
6. Lần đầu mở trang sẽ cài Service Worker (cần mạng).

## Cài lên iPhone / Android

1. Mở URL GitHub Pages bằng **Safari** (iPhone) hoặc Chrome (Android).
2. Nhấn nút **Chia sẻ** → **Thêm vào MH chính** → **Thêm**.
3. Mở ứng dụng từ biểu tượng trên màn hình chính (chạy như app độc lập).

## Lưu ý quan trọng

- Chỉ hỗ trợ PDF **đã có text layer** (không phải bản scan ảnh thuần). Nếu là scan, hãy OCR trước.
- Bản dịch tiếng Việt cần mạng lần đầu (sau đó được cache).
- Dữ liệu lưu hoàn toàn trên thiết bị (IndexedDB), không gửi lên server.

## License

MIT License — xem file [LICENSE](./LICENSE).
