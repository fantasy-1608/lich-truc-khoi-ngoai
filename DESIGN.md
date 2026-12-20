---
version: alpha
name: Lich truc Studio
description: Expressive personal roster with a dominant monthly calendar, cobalt navigation and fluid contextual motion.
colors:
  background: '#EEF2F8'
  surface: '#FFFFFF'
  surface-subtle: '#F5F7FC'
  surface-inset: '#EDF1F7'
  border: '#DCE3EF'
  ink: '#10151F'
  ink-muted: '#3D4656'
  ink-subtle: '#596273'
  primary: '#1D4ED8'
  primary-hover: '#1E3FA8'
  primary-soft: '#E5EDFF'
  on-primary: '#FFFFFF'
  warning: '#9A3412'
  warning-soft: '#FFEDD5'
  critical: '#BE123C'
  critical-soft: '#FFE4E6'
  dark-background: '#1F2430'
  dark-surface: '#2A303D'
  dark-surface-subtle: '#323949'
  dark-surface-inset: '#252B37'
  dark-border: '#454E61'
  dark-ink: '#E3E7EF'
  dark-ink-muted: '#C3CAD8'
  dark-ink-subtle: '#A9B2C4'
  dark-primary: '#A9BFF5'
  dark-primary-hover: '#C8D6FA'
  dark-primary-soft: '#3A4766'
typography:
  display:
    fontFamily: Roster Sans
    fontSize: 1.9rem
    fontWeight: 800
    lineHeight: 1.3
    letterSpacing: -0.035em
  title:
    fontFamily: Roster Sans
    fontSize: 1.5rem
    fontWeight: 700
    lineHeight: 1.4
  heading:
    fontFamily: Roster Sans
    fontSize: 1.25rem
    fontWeight: 700
    lineHeight: 1.4
  mobile-title:
    fontFamily: Roster Sans
    fontSize: 1.1rem
    fontWeight: 700
    lineHeight: 1.4
  body:
    fontFamily: Roster Sans
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: Roster Sans
    fontSize: 0.9rem
    fontWeight: 700
    lineHeight: 1.4
  navigation:
    fontFamily: Roster Sans
    fontSize: 0.85rem
    fontWeight: 700
    lineHeight: 1.4
  compact:
    fontFamily: Roster Sans
    fontSize: 0.8rem
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontFamily: Roster Sans
    fontSize: 0.75rem
    fontWeight: 400
    lineHeight: 1.5
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  xxl: 32px
rounded:
  row: 7px
  badge: 8px
  button: 10px
  icon: 11px
  control: 12px
  mobile: 14px
  strip: 15px
  panel: 16px
  avatar: 18px
  shell: 20px
  full: 999px
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.on-primary}'
    rounded: '{rounded.button}'
    padding: 12px
  personal-strip:
    backgroundColor: '{colors.primary-soft}'
    textColor: '{colors.ink}'
    rounded: '{rounded.strip}'
    padding: 16px
---

## Overview

**Cập nhật 20/12/2026 — "Ô màu theo tua"** (người dùng chọn trong 3 mẫu; thay mục "Bảng trực gọn, rõ" và "Màu" ngay dưới ở phần ô lịch, tab và thanh công cụ). Cả ô ngày tô màu nhạt của tua, bo góc 12px, cách nhau 8px, không kẻ lưới. Ngày chữ lớn; tên tua chữ màu; tên bác sĩ viết liền dòng, mỗi bác sĩ một dòng canh trái có chấm đầu dòng màu tua, giữ "Bs." trước mỗi tên (người dùng yêu cầu, để tôn trọng), bỏ số thứ tự; số ngày và tên tua canh giữa, gạch ngang màu tua ngăn tên tua với thành viên. Hôm nay: viền đậm 3px. Tab kiểu nút gạt. Thống kê, lưu vào điện thoại, xuất PDF gom vào "Công cụ" (`components/common/ToolsMenu.tsx`); "Tìm nhanh" chỉ còn phím Cmd/Ctrl K. Tab Hoạt động khoa dùng cùng ô `.tc-cell`: tên tua bấm để xem đủ người; Ứng trực, PKĐK, PKDV là danh sách chấm đầu dòng theo màu vai trò, không đóng khung. Mã ở cuối `roster-studio.css`, lớp `.tc-*` và `.dc-*`.

**Bổ sung 20/12/2026 — điện thoại (lịch Khối ngoại):** một ô chọn bác sĩ cùng hàng với "Công cụ" (không còn ô tìm và nút "Đánh dấu" riêng); chọn tên là ngày trực có nhãn "Trực", dòng tên có vạch và in đậm. Ngày đang chọn viền xanh đậm, hôm nay là số trong vòng tròn xanh. Nút sáng/tối nằm trong Cài đặt. Ngày viết dạng ngày/tháng.

**Chuyển động trên điện thoại (20/12/2026, người dùng yêu cầu chăm chút thêm):** khung chọn ngày trượt co giãn (Lucian #416); danh sách trong ngày lướt vào từng dòng theo hướng chọn (#039); thanh dưới trượt; nút lún khi chạm; nhãn "Trực" nảy ra; số ca cuộn; "Công cụ" bung ra; bảng chi tiết ca trượt từ dưới lên. Ô chọn bác sĩ trên điện thoại là danh sách riêng hai cột (`DoctorPicker.tsx`, #031/#037), không dùng danh sách mặc định của máy. Tắt hết khi máy bật giảm chuyển động. Mã ở cuối `roster-studio.css`.

**Bổ sung 20/12/2026 — theo dõi một người (tab Hoạt động khoa):** mỗi nhiệm vụ một màu, trình bày phẳng như tab Khối ngoại, không đóng khung (Ứng trực cam; PKĐK và PKDV cùng xanh ngọc), thay cho màu vai trò xanh lá/xanh dương/tím trước đó. Chọn bác sĩ ở ô "Xem theo bác sĩ", hoặc bấm vào tên trực chính (người chỉ xem bấm tên nào cũng được), hoặc rê chuột vào tên: tên, tua và nhiệm vụ khác mờ đi; bấm lại, bấm dấu × cạnh ô chọn hoặc Esc để bỏ. Người có quyền sửa bấm tên phân công vẫn mở bảng sửa. Thống kê, lưu vào điện thoại, xuất PDF của tab này bày thẳng trên thanh trên (không gom trong "Công cụ").

**Thống kê cân bằng (20/12/2026):** nêu mức chênh (tới 3 điểm: cân bằng; trên 6: lệch nhiều) giữa người có làm việc khoa. Tháng còn sửa được: chỉ ra chỗ trống và gợi ý chuyển việc theo ngày, tránh người trực hôm đó hoặc hôm trước, chỉ giao loại việc người đó từng làm; người có quyền sửa bấm áp dụng và hoàn tác được. Tháng đã khóa: chỉ gợi ý bù ở tháng sau. Mã ở `utils/workloadBalance.ts`.

**Cập nhật 20/12/2026 — "Bảng trực gọn, rõ"** (người dùng chọn). Phẳng, kẻ ô, chữ đậm, không đổ bóng, không nghiêng logo; góc 5–10px (thay khung 20px / panel 16px bên dưới); tab chọn nền mực đậm; tên tua là tiêu đề gạch chân trong ô ngày và luôn hiện đủ; cảnh báo xuống dòng, không che tên bác sĩ. Mục này ưu tiên hơn mô tả cũ về màu, bóng và bo góc. Mã nằm ở cuối `roster-studio.css`.

**Màu (20/12/2026):** người dùng thấy bản mực đen quá tối. Tab chọn, logo và hàng thứ dùng xanh chủ đạo; mỗi tua một màu cố định (xanh dương, xanh lá, tím, hồng tím — `utils/tourColor.ts`), tránh vàng và đỏ vì dành cho cảnh báo.

**Bổ sung 20/12/2026 — xem nhanh hơn:** mọi thiết bị mở tháng hiện tại; "Ca của tôi" nằm trên thanh tháng; cột bên chỉ hiện khi đã chọn tên hoặc đang tìm; Hoạt động khoa thu kíp trực thành "Tua Bs. …" (bấm để xem đủ tên); nút trên điện thoại tối thiểu 44px; người chỉ xem không thấy khung yêu cầu chờ xử lý.

Thiết kế lịch cá nhân có biểu cảm, ưu tiên xem nhanh toàn tháng và ca của mình. Brief mới ngày 24/10/2026 thay thế hướng quiet clinical cũ: đây là sản phẩm lịch, không áp dụng giới hạn thẩm mỹ của HIS. Các tên tab, nội dung thực và hành vi phân công được giữ nguyên.

## Colors

Cobalt dẫn đường cho tương tác. Bề mặt trắng trên nền sương; chế độ tối dùng nền than và cobalt sáng. Amber và rose chỉ biểu thị trạng thái cảnh báo hiện có. Luôn có nhãn kèm màu.

## Typography

Dùng Roster Sans (Noto Sans được lưu cục bộ), đầy đủ dấu tiếng Việt. Tiêu đề tháng lớn; số dùng tabular figures; nội dung lịch 12–15px. Không tải thêm font từ mạng.

## Layout

Thanh điều hướng gọn, tab trượt ở giữa. Thanh điều khiển tháng đứng trước khu vực Ca của tôi; lịch tháng là vùng chính. Desktop rộng có bảng thông tin bên phải; tablet ưu tiên lịch; điện thoại dùng tuần/ngày và điều hướng dưới. Ca của tôi cho phép chọn tên, ghi nhớ trên thiết bị, đánh dấu trong tháng, mở chi tiết và nhảy tới ca sắp tới trong tháng đang xem.

## Elevation & Depth

Khung lịch dùng bóng mềm 0 14px 44px -24px #213f7c40; không chồng nhiều lớp card. Kính mờ chỉ trên thanh điều hướng sticky, có nền gần đục để đọc rõ khi trình duyệt không hỗ trợ blur.

## Shapes

Khung 20px, panel 16px, control 10–12px; lưới tháng vẫn liền mạch để đọc ngày và hàng chính xác. Pill dành riêng cho tab và trạng thái ngắn.

## Components

- Lucian #039: tab pill với chuyển động 500ms cubic-bezier(.34,1.45,.64,1), chuyển sang React state và kích thước co giãn.
- Lucian #273: bảng ngữ cảnh dựa trên người đang được chọn; chuyển động vào 350ms, danh sách lấy từ lịch thật.
- Lucian #046: tìm nhanh bằng Cmd/Ctrl K, hỗ trợ tên không dấu, phím mũi tên, Enter và Esc. Native dialog giữ focus trong bảng lệnh và trả focus về nơi mở. Kết quả chạy công cụ thật, không ghi lịch khi tìm kiếm.
- Lucian #219: đổi theme bằng circular reveal 700ms từ nút giao diện qua View Transitions API; dùng một cây DOM, fallback đổi theme trực tiếp nếu thiếu API hoặc bật reduced motion.
- Lucian #004: xuất PDF có trạng thái busy và checkmark khi hàm xuất hoàn tất. Thanh chuyển động không giả phần trăm tiến độ. Lỗi giữ thông báo và cho phép thử lại, ngăn xuất trùng, dọn timer khi unmount.
- Lịch mini ở inspector: tháng bắt đầu thứ Hai, hiện mọi ngày trong tháng; chấm đỏ dưới ngày có ca, chú thích rõ ý nghĩa, viền ngày hôm nay và nền cobalt ngày được chọn. Bấm ngày đưa lịch lớn tới cùng ngày; hỗ trợ mũi tên, Home/End và Enter.
- Ca của tôi: chọn tên chỉ cập nhật localStorage hiện có. Highlight không chỉnh lịch, không ghi backend.
- Chuyển tháng: translateX 20px và opacity trong 300ms. Mỗi tháng có key riêng để phát lại animation khi chuyển liên tục.
- Hover/nhấn: 120–180ms. Tắt animation và transition khi prefers-reduced-motion.
- Giữ nguyên trạng thái loading, lỗi, không có dữ liệu, quyền xem/sửa và các luồng PDF/ICS hiện có.

## Do's and Don'ts

- Ưu tiên lịch tháng, sau đó là ca cá nhân; công cụ quản trị đứng sau.
- Giữ lịch sử, snapshot, thứ tự tua, phân công và quyền chỉnh sửa.
- Dùng dữ liệu thật để tính số ca; không thêm số liệu minh họa.
- Không tự động chuyển tab, chạy hiệu ứng lặp trên nội dung lịch hoặc cản thao tác để chờ animation.
- Không dùng tên hoặc nội dung giả làm thông tin thật.
- Push và deploy chỉ khi người dùng yêu cầu; luôn kiểm tra production sau khi phát hành.
