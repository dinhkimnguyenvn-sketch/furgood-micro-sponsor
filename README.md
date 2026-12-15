# FurGood Micro-Sponsor

Ứng dụng React + Tailwind dành cho PetFinder.my và cộng đồng cứu hộ tại Malaysia. Giao diện hỗ trợ tiếng Anh, tiếng Việt, tiếng Mã Lai, tiếng Trung giản thể và tiếng Tây Ban Nha. Bộ chọn ở thanh điều hướng lưu ngôn ngữ trong trình duyệt. Giá trị tài trợ dùng đơn vị RM ở mọi ngôn ngữ.

[Website công khai](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/) · [Dashboard giám khảo](https://furgood-micro-sponsor.kh-ng-gian-l-7462.chatgpt.site/#dashboard) · [Notebook tái lập mô hình](submission/furgood-adoption-model.ipynb) · [Bản nháp Writeup](submission/writeup.md)

## Chạy ứng dụng

```sh
pnpm install
pnpm dev
```

Chạy `pnpm build` để tạo thư mục `dist/` cho static hosting, hoặc `pnpm preview` để kiểm tra bản build trên máy. Dashboard có thể mở trực tiếp bằng `#dashboard`.

## Luồng demo

- Vuốt trên điện thoại hoặc dùng mũi tên để duyệt 12 hồ sơ mẫu. Có thể lọc chó/mèo, sắp theo độ khẩn cấp hoặc giá vật phẩm đang mở thấp nhất.
- Chọn một vật phẩm trong Smart Care-Basket, chọn phương thức và xác nhận. Cả bốn phương thức, kể cả PayPal Sandbox, được mô phỏng trong ứng dụng. Ứng dụng cập nhật số tiền, ghi biên nhận vào bộ nhớ trình duyệt và mô phỏng phân bổ 100% cho đơn vị cứu hộ.
- Ban giám khảo có thể nhập thông số ở trang Dashboard và thay đổi lượt truy cập, tỷ lệ ủng hộ hoặc mức ủng hộ trung bình để xem ước tính gây quỹ. Hosting giả định sử dụng gói static edge miễn phí.

## Mô hình và dữ liệu

`src/model.json` chứa các cây LightGBM 4.6.0 huấn luyện từ `petfinder-adoption-prediction/train/train.csv` trong ZIP do người dùng cung cấp. Mô hình ước tính khả năng thú cưng vẫn chưa được nhận nuôi vào 30 ngày kể từ lúc đăng hồ sơ, tương ứng `AdoptionSpeed` bằng 3 hoặc 4. Tập đánh giá được tách theo `RescuerID`. Mã người cứu hộ chỉ dùng để chia tập. [Tài liệu nhãn PetFinder.my](https://www.kaggle.com/competitions/petfinder-adoption-prediction/data?select=BreedLabels.csv)

Mô hình cơ bản dùng tuổi, loài, tiêm chủng và chấn thương. Khi nhập thêm chi tiết hồ sơ, dashboard dùng mô hình mở rộng với 11 trường bổ sung gồm giới tính, kích cỡ trưởng thành, độ dài lông, tẩy giun, triệt sản, số thú cưng, phí nhận nuôi, số ảnh, số video, chỉ dấu lai hoặc nhiều giống, và độ dài mô tả. Cây đã xuất có nhánh cho trường còn thiếu. Chế độ nhập cơ bản và các hồ sơ mẫu hiện có dùng mô hình bốn trường.

Mô hình mở rộng đạt ROC AUC **0,6967** so với **0,6341** của mô hình cơ bản trên cùng 2.848 hồ sơ đánh giá. Mức này đo trên hồ sơ có các trường bổ sung trong dữ liệu đánh giá. Script chọn cấu hình và số cây trên một tập xác thực theo nhóm cứu hộ nằm trong phần phát triển, sau đó huấn luyện lại trên 12.145 hồ sơ. Tập đánh giá được giữ riêng.

Mức tiêm chủng một phần được ánh xạ vào nhóm chưa rõ vì bộ dữ liệu có ba mức đã tiêm, chưa tiêm và chưa rõ. Số ngày ở trạm là đầu vào của quy tắc gợi ý chăm sóc. Bộ Pawpularity có nhãn mức độ thu hút của ảnh và nằm ngoài luồng dự báo nhận nuôi. Giao diện duyệt thú cưng tải điểm và giỏ chăm sóc đã tính sẵn từ `src/pets.json`. Dashboard chạy cả hai mô hình trực tiếp trên trình duyệt.

Để tái tạo mô hình, dùng Node.js 22 trở lên và Python với `lightgbm==4.6.0`, `numpy==2.2.6` và `scipy==1.15.3`. Chạy `python tools/train_model.py "đường/dẫn/petfinder-ai-fur-good.zip"`. Script đọc trực tiếp CSV trong ZIP, đối chiếu xác suất JavaScript với LightGBM trên toàn bộ tập đánh giá cho cả hai mô hình và 100 ca thiếu trường, rồi tính lại giỏ chăm sóc cho 12 hồ sơ mẫu. Kết quả đánh giá nằm trong trường `evaluation` của `src/model.json`. Website đã build chỉ cần máy chủ tệp tĩnh.

Ảnh hồ sơ lấy từ [Unsplash](https://unsplash.com/), với mã ảnh trong từng hồ sơ. Ảnh banner chụp một chú chó từ trạm cứu hộ trong lúc đi dạo. [Ảnh của Angela Handfest trên Unsplash](https://unsplash.com/photos/a-close-up-of-a-dog-looking-up-at-the-camera-MF0ZGVdWxkM). Các tên, tình trạng và khoản gây quỹ trong hồ sơ là dữ liệu minh họa.
