# FurGood Micro-Sponsor

[Website công khai](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/) · [Dashboard](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/#dashboard) · [Sổ quỹ dạng JSON](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/api/ledger)

FurGood là bản demo gây quỹ số cho PetFinder.my và cộng đồng cứu hộ tại Malaysia. Người ủng hộ tài trợ một khoản chăm sóc cụ thể. Các hồ sơ thú cưng và thanh toán đều là mô phỏng.

## Cách hoạt động

- Gallery có 12 hồ sơ, lọc được theo loài, độ khẩn cấp và chi phí. Thẻ hiển thị tình trạng tiêm chủng, triệt sản và số ngày ở trạm. Trường thiếu hiện “Chưa rõ”.
- Người ủng hộ có thể góp tối đa RM10 một phần hoặc tài trợ trọn một hạng mục nếu mục tiêu còn đủ. Touch ’n Go, GrabPay, thẻ và PayPal Sandbox đều được mô phỏng.
- Sổ quỹ Cloudflare D1 đồng bộ số dư. Máy chủ kiểm tra giá, mục tiêu, lượt gửi lặp và giới hạn tốc độ. Kiểm thử trên hai trình duyệt độc lập cho thấy Olive tăng từ RM60 lên RM70 và giữ số dư sau khi tải lại. API công khai chỉ trả tổng tăng thêm theo mã hồ sơ. Biên nhận lưu trên trình duyệt người ủng hộ.

## Max và kế hoạch chăm sóc

Max có Urgency 96/100 và Adoption Risk 59%. Urgency diễn tả nhu cầu chăm sóc. Adoption Risk ước tính khả năng vẫn chưa được nhận nuôi sau 30 ngày kể từ khi đăng. Chấn thương nghiêm trọng mở gói nuôi tạm 30 ngày dù điểm rủi ro nhận nuôi dưới 65%. Hai điều kiện khác là ở trạm đủ 30 ngày hoặc điểm chăm sóc đã hiệu chuẩn đạt 65%. Món khám chấn thương có thể góp RM10 hoặc tài trợ đủ RM50.

## Kết quả mô hình

LightGBM được huấn luyện trên dữ liệu PetFinder.my từ ZIP cuộc thi. Chia tập theo nhóm cứu hộ. Trên cùng 2.848 hồ sơ đánh giá, ROC AUC lần lượt là 0,6341 (bốn trường), 0,6967 (bảng mở rộng) và 0,6999 (thêm văn bản). Điểm bảng dùng cho quyết định mở giỏ được hiệu chuẩn riêng, với Brier từ 0,2214 xuống 0,2207. Thử nghiệm ảnh làm giảm AUC, nên ảnh gốc chưa dùng để tính điểm triển khai. Dashboard chạy suy luận trong trình duyệt.

## Chi phí và giới hạn

Với 1.000 người dùng mỗi tháng, kịch bản bảo thủ là RM400 (2% × RM20) và kịch bản mục tiêu là RM1.250 (5% × RM25). Đây là giả định, với thanh toán và tiền gây quỹ vẫn trong mô phỏng. Chưa có dữ liệu chuyển đổi thật hoặc đối soát hóa đơn triển khai thật.
