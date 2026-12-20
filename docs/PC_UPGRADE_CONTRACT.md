# Hợp đồng Tư vấn nâng cấp PC

**FR-010 / BR-011**. `POST /api/upgrades/search` nhận máy người dùng nhập hoặc nạp từ `GET /api/builds/saved` (luồng xác thực hiện có). Nâng cấp chỉ nhận mã linh kiện, không đọc/sửa bản lưu theo ID, không tạo đơn hoặc ghi dữ liệu.

Request gồm `components` (mã UUID theo khe CPU/MAINBOARD/RAM/GPU/PSU/CASE/COOLER/SSD), `useIgpu`, `addons` (mã và số lượng), `peripheralIds`, `workload` (`gaming`, `office`, `gaming_2k_aaa`, `video_editing_4k`, `web_dev_docker`, `design`, `ai`, `vm`, `multitask`, `storage`), `budgetVnd`, `lockedSlots` và `allowedCompanions` (PSU/MAINBOARD). Mỗi khe lõi chỉ có một sản phẩm. Các ổ HDD ở phần mở rộng giữ nguyên số lượng. Máy dùng đồ họa tích hợp giữ chế độ đó nếu chưa cho phép thêm GPU.

Response gồm `status` (`found`, `incomplete`, `blocked`, `keep`), `baselineScore`, `plans` (tối đa ba), `reasons` và `limited`. Một phương án gồm món giữ, món thay, giá mua, tổng chi, điểm trước/sau, chênh lệch và lý do xếp hạng. So sánh dùng chỉ số hiệu năng và độ phù hợp theo trọng số của cùng một nhu cầu, chuẩn hóa trên thang 100. Kết quả ước tính. Đầu vào sai kiểu, sai nhóm hoặc mã không có hiệu lực trả lỗi kiểm tra đầu vào hiện có.

Mỗi nhóm xét tối đa 24 linh kiện đang bán, ưu tiên còn hàng và trong ngân sách khi phải cắt tập. Các cặp được xét cùng trường hợp chuyển nền tảng ba món mô tả bên dưới. Xếp theo mức tăng điểm, giá mua, số món thay và khóa ổn định.

### Kiểm tra cấu hình và lựa chọn phương án

Máy đang dùng phải qua kiểm tra tương thích trước khi tính điểm. Nếu có xung đột, trả `blocked` và nêu lỗi trên máy đang dùng. Nếu thiếu thông số bắt buộc, trả `incomplete`. Cả hai trường hợp đều chưa có điểm gốc. Riêng Nâng cấp PC kiểm tra thêm tải ước tính cho mỗi ổ HDD (8 W), quạt vỏ máy (3 W) và card mở rộng (10 W), nhân theo số lượng. Bộ kiểm tra tương thích dùng chung giữ quy tắc của nhánh nền.

Loại phương án mua hai món nếu chỉ mua một trong hai đã đạt điểm bằng hoặc cao hơn và thỏa các điều kiện. Khi không tìm được phương án vì ràng buộc, ưu tiên giải thích các phương án tăng điểm cần thay đổi ít điều kiện nhất. Khóa nguồn hoặc bo mạch chủ sẽ bỏ quyền thay kèm tương ứng trên giao diện. Đổi tài khoản hoặc đăng xuất sẽ xóa bản nháp trên màn hình, giữ nguyên bản đã lưu.

## Hai lượt demo với dữ liệu mẫu

Mở **Nâng cấp PC**. Chọn Core i5-12400F, MSI PRO B760M-A WIFI DDR4, Kingston Fury Beast 16 GB DDR4, RTX 3060 12 GB, Cooler Master MWE 650W V2, Montech Air 100 Lite, Thermalright Peerless Assassin 120 SE và WD Black SN770 1 TB. Trên bản demo tách riêng cũng có thể đăng nhập tài khoản khách mẫu và nạp **Demo nâng cấp RTX 3060**.

1. Chọn **Chơi game**, nhập **12.000.000 đồng** và khóa bảy khe ngoài card đồ họa. Với dữ liệu mẫu khi kiểm thử, phương án đầu là RX 7700 XT giá **11.290.000 đồng**, điểm **63,10 → 81,54**.
2. Giữ nguyên máy, đánh dấu **Bắt buộc giữ card đồ họa**, rồi tìm lại. Web báo chưa có phương án phù hợp và nêu ràng buộc card đồ họa đang bị khóa. Bỏ khóa này để chạy lại lượt đầu.

## Mở rộng FR-010 / BR-011

Kết quả có thêm analysis (nhận xét theo nhu cầu), suggestions (điều chỉnh chỉ khi người dùng chọn), mỗi phương án có badges và verdict. Chọn đại diện tăng điểm cao nhất, chi phí thấp nhất và tăng điểm trên mỗi triệu đồng cao nhất, gộp nhãn trùng rồi bổ sung theo thứ tự cũ đến ba phương án. Ưu tiên mức tăng từ 1 điểm cho nhãn tiết kiệm và hiệu quả nếu có. Dưới 1 điểm hoặc dưới 0,25 điểm/triệu là chưa đáng, dưới 3 điểm hoặc dưới 1 điểm/triệu là cân nhắc. Đây là ngưỡng tư vấn thử nghiệm, không phải số đo thực tế.

Mở bản sao trong Tự lắp hoặc lưu bản mới qua /builds/custom và /builds/:id/save sau khi kiểm tra lại phương án. POST /api/cart/upgrade nhận items gồm 1–3 cặp componentId, priceVnd khác mã. Kiểm tra lại giá và tồn, bảo đảm mỗi món có ít nhất một chiếc trong giỏ lẻ của phiên hiện tại, không tăng số lượng nếu đã có. Ghi cùng giao dịch, không tạo đơn.

## FR-010 mở rộng lần hai (thay các giới hạn tương ứng ở trên)

Cho phép 1–2 món hoặc bộ ba CPU + MAINBOARD + RAM khi CPU cần đổi bo và bo mới không nhận RAM cũ. Giữ chế độ đồ họa tích hợp trừ khi người dùng cho phép lắp GPU. `allowDiscreteGpu` cho phép thêm card rời cho máy dùng đồ họa tích hợp. RAM và SSD chỉ được thay nguyên sản phẩm. Bản lưu từ bản thử nghiệm có nhiều sản phẩm cùng khe không được nạp vào Nâng cấp PC. Khóa luôn ưu tiên. Giỏ nâng cấp nhận tối đa 3 mã. Giữ các lựa chọn có lợi thế về giá hoặc điểm và những lựa chọn đồng hạng. So sánh dung lượng, VRAM, tải điện và công suất. Thiếu thông tin chỉ phân tích sơ bộ.

Điểm chuyên biệt là quy ước so sánh nội bộ. Lưu trữ tính tỉ lệ dung lượng SSD đến 2.000 GB. AI dùng 60% theo VRAM đến 16 GB, thiết kế dùng 30% đến 8 GB, phần còn lại lấy từ hồ sơ video. Máy ảo và đa nhiệm dùng 50% điểm lập trình và 50% dung lượng RAM đến 64 hoặc 32 GB. Khi lưu bản mới, dùng hồ sơ nền tương ứng, chi phí nâng cấp nằm trong ghi chú. Không dùng để khẳng định tốc độ thực tế hoặc khả năng chạy phần mềm cụ thể.

Ca thử đổi nền tảng với dữ liệu mẫu dùng Ryzen 5 5600, B550M DDR4 và các món còn lại của máy demo. Cho phép thay bo mạch, mở khóa CPU, RAM và bo, ngân sách 30 triệu. Khi thử SSD, chọn nhu cầu tăng dung lượng và mở khóa ổ lưu trữ. Nếu danh mục có ổ cùng loại kết nối, dung lượng cao hơn và đủ ngân sách, hệ thống có thể đề xuất thay ổ hiện tại. Bản lưu mới chỉ có một ổ trong khe SSD.

Nâng cấp PC từ chối nạp bản lưu thử nghiệm có nhiều sản phẩm trong cùng khe lõi. Cả hai cơ sở dữ liệu cục bộ đã được kiểm tra và không có bản lưu RAM hoặc SSD số lượng 2.
