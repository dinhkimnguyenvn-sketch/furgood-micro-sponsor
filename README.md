# FurGood Micro-Sponsor

Ứng dụng React + Tailwind dành cho PetFinder.my và cộng đồng cứu hộ tại Malaysia. Giao diện hỗ trợ tiếng Anh, tiếng Việt, tiếng Mã Lai, tiếng Trung giản thể và tiếng Tây Ban Nha. Bộ chọn ở thanh điều hướng lưu ngôn ngữ trong trình duyệt. Giá trị tài trợ dùng đơn vị RM ở mọi ngôn ngữ.

[Demo công khai](https://furgood-ledger-review.kh-ng-gian-l-7462.chatgpt.site/) · [Kaggle Notebook công khai](https://www.kaggle.com/code/kimnguyninh/furgood-adoption-risk-lightgbm-browser-model) · [Video demo trên YouTube](https://youtu.be/mNzBHf4th5k) · [Writeup của bản cập nhật](submission/writeup-impact-review.md)

## Chạy ứng dụng

```sh
pnpm install
pnpm dev
```

Chạy `pnpm build` để tạo thư mục `dist/` cho static hosting, hoặc `pnpm preview` để kiểm tra bản build trên máy. Dashboard có thể mở trực tiếp bằng `#dashboard`.

Để kiểm tra bản cuối với sổ quỹ mô phỏng dùng chung trên máy, chạy `pnpm run build:worker`, rồi `node tools/preview_worker.mjs` bằng Node.js 24. Mở `http://127.0.0.1:4182/#dashboard`. Sổ quỹ trên máy được tạo mới mỗi khi khởi động lại. [Writeup cuối](submission/writeup-final.md) · [Quy trình pilot](submission/pilot-protocol.md)

[Cấu hình Netlify](netlify.toml) triển khai bản tĩnh, với sổ quỹ mô phỏng cục bộ. Bản đồng bộ dùng `pnpm run build:worker` và triển khai `dist/server/index.js` dưới dạng Cloudflare Worker với binding D1 `DB`. Áp dụng các migration trong `drizzle/` theo thứ tự trước khi kích hoạt Worker mới. [Migration tổng hợp](drizzle/0002_furgood_item_totals.sql) giữ lại giao dịch cũ và tạo số dư từng món từ lịch sử đã ghi. Chạy `pnpm run test:ledger` trên Node.js 24 để kiểm tra giới hạn từng món, lượt góp đồng thời và lượt gửi lại.

## Luồng demo

- Vuốt trên điện thoại hoặc dùng mũi tên để duyệt 12 hồ sơ mẫu. Có thể lọc chó/mèo, sắp theo độ khẩn cấp hoặc giá vật phẩm đang mở thấp nhất.
- Trong Smart Care-Basket, người ủng hộ có thể góp một phần tối đa RM10 hoặc tài trợ đủ hạng mục nếu chiến dịch còn đủ hạn mức. Cả bốn phương thức đều mô phỏng. Trên website công khai, D1 lưu số dư tập trung, còn biên nhận lưu ở trình duyệt. API kiểm tra hạn mức, chống ghi trùng và giới hạn lượt ghi.
- Chấn thương nghiêm trọng, ít nhất 30 ngày ở trạm hoặc điểm bảng hiệu chuẩn từ 65% đều có thể mở hạng mục nuôi tạm 30 ngày. Thẻ hiển thị lý do áp dụng, tình trạng tiêm chủng, triệt sản và số ngày ở trạm. Các trường thiếu hiển thị là chưa rõ. Tình trạng ở trạm đổi kế hoạch chăm sóc mà không đổi dự báo tính từ ngày đăng.
- Trình mô phỏng hiển thị kịch bản bảo thủ RM400 và kịch bản mục tiêu RM1.250 trên 1.000 người dùng mỗi tháng. Ngân sách sổ quỹ liên thiết bị là kịch bản cho giai đoạn thử nghiệm production.

## Mô hình và dữ liệu

`src/model.json` chứa các cây LightGBM 4.6.0 huấn luyện từ `petfinder-adoption-prediction/train/train.csv` trong ZIP do người dùng cung cấp. Mô hình ước tính khả năng thú cưng vẫn chưa được nhận nuôi vào 30 ngày kể từ lúc đăng hồ sơ, tương ứng `AdoptionSpeed` bằng 3 hoặc 4. Tập đánh giá được tách theo `RescuerID`. Mã người cứu hộ chỉ dùng để chia tập. [Tài liệu nhãn PetFinder.my](https://www.kaggle.com/competitions/petfinder-adoption-prediction/data?select=BreedLabels.csv)

Mô hình cơ bản dùng tuổi, loài, tiêm chủng và chấn thương. Khi nhập thêm chi tiết hồ sơ, dashboard dùng mô hình mở rộng với 11 trường bổ sung gồm giới tính, kích cỡ trưởng thành, độ dài lông, tẩy giun, triệt sản, số thú cưng, phí nhận nuôi, số ảnh, số video, chỉ dấu lai hoặc nhiều giống, và độ dài mô tả. Cây đã xuất có nhánh cho trường còn thiếu. Chế độ nhập cơ bản và các hồ sơ mẫu hiện có dùng mô hình bốn trường.

Khi có mô tả, dashboard trộn mô hình bảng, LightGBM với 16 thành phần SVD trên TF-IDF, và bộ phân loại từ/cụm từ có regularization. Từ vựng, IDF và trọng số được khớp từ dữ liệu huấn luyện tương ứng với từng bước. Mô hình văn bản đạt ROC AUC **0,6999**, so với **0,6967** của mô hình bảng và **0,6341** của mô hình cơ bản trên cùng 2.848 hồ sơ đánh giá. Brier và LogLoss của mô hình bảng vẫn thấp hơn. Script chọn cấu hình và trọng số trộn trên tập xác thực tách theo nhóm cứu hộ, sau đó huấn luyện lại trên 12.145 hồ sơ phát triển.

Mức tiêm chủng một phần được ánh xạ vào nhóm chưa rõ vì bộ dữ liệu có ba mức đã tiêm, chưa tiêm và chưa rõ. Số ngày ở trạm là đầu vào của quy tắc gợi ý chăm sóc. Bộ Pawpularity có nhãn mức độ thu hút của ảnh và nằm ngoài luồng dự báo nhận nuôi. Dữ liệu về ảnh và video trong mô hình là số lượng tệp. Giao diện duyệt thú cưng tải điểm và giỏ chăm sóc đã tính sẵn từ `src/pets.json`. Dashboard chạy cả ba chế độ trực tiếp trên trình duyệt.

Để tái tạo mô hình, dùng Node.js 24 và Python với `lightgbm==4.6.0`, `numpy==2.2.6` và `scipy==1.15.3`. Chạy `python tools/train_model.py "đường/dẫn/petfinder-ai-fur-good.zip"`. Script đọc trực tiếp CSV trong ZIP và đối chiếu 8.644 xác suất giữa JavaScript với mã tham chiếu Python trên cả ba chế độ, gồm 100 ca thiếu trường. Sau đó script tính lại giỏ chăm sóc cho 12 hồ sơ mẫu. Kết quả đánh giá nằm trong trường `evaluation` của `src/model.json`. Website đã build chỉ cần máy chủ tệp tĩnh.

Để tái lập thử nghiệm hiệu chuẩn và ảnh, cài thêm Pillow rồi chạy `python tools/evaluate_photo_calibration.py "đường/dẫn/petfinder-ai-fur-good.zip"`. Thêm `--write-calibration` để xuất hệ số cho dashboard và chạy `node tools/precompute.mjs --catalog-only` để cập nhật giỏ mẫu. Đặc trưng ảnh được đánh giá ngoại tuyến, còn mô hình với ảnh chưa được triển khai vì làm giảm AUC trên tập đánh giá.

Ảnh hồ sơ lấy từ [Unsplash](https://unsplash.com/), với mã ảnh trong từng hồ sơ. Ảnh banner chụp một chú chó từ trạm cứu hộ trong lúc đi dạo. [Ảnh của Angela Handfest trên Unsplash](https://unsplash.com/photos/a-close-up-of-a-dog-looking-up-at-the-camera-MF0ZGVdWxkM). Các tên, tình trạng và khoản gây quỹ trong hồ sơ là dữ liệu minh họa.
