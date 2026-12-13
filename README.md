# Dòng tiền thật

Web tĩnh xem khối lượng mua/bán chủ động của 10 mã vốn hoá lớn nhất thị trường theo ngày, tuần, tháng,
trước và sau khi bỏ các lệnh «auto» (cùng khối lượng lặp lại dồn dập hoặc đều nhịp). Ngưỡng lọc chỉnh ngay trên trang.

- `docs/`: trang web (HTML/CSS/JS thuần, không build, không khoá API). Dữ liệu ở `docs/data/<MÃ>/<ngày>.json`.
- `collector/collect.py`: lấy khớp lệnh phiên gần nhất từ KBS qua thư viện vnstock (giấy phép cá nhân, phi thương mại).
- `collector/symbols.json`: danh sách mã.

## Cập nhật dữ liệu sau mỗi phiên

Nguồn chỉ trả khớp lệnh của phiên gần nhất, nên phải chạy sau 15:10 giờ Việt Nam mỗi ngày giao dịch để tích luỹ tuần/tháng:

```bash
./update.sh
```

Script chạy collector, commit dữ liệu mới và push; GitHub Pages tự đăng lại trong khoảng một phút.
Biến `VNSTOCK_PYTHON` trỏ tới python có cài vnstock (mặc định là venv của dự án finreader trên Mac của Tùng).

## Xem thử tại máy

```bash
cd docs && python3 -m http.server 8765
```

Thông tin chỉ để tham khảo, không phải khuyến nghị đầu tư.
