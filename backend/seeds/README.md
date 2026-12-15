# Script seed

Toàn bộ script seed nằm trong thư mục này. Chạy các lệnh npm từ thư mục `backend` để nạp cấu hình `.env` của backend:

```powershell
cd backend
npm run seed:admin
```

| Lệnh npm | Script |
| --- | --- |
| `npm run seed:admin` | `seeds/seedAdmin.js` |
| `npm run seed:demo-accounts` | `seeds/seedDemoAccounts.js` |
| `npm run seed:military-demo` | `seeds/seedMilitaryDemoStudents.js` |
| `npm run seed:facilities-accounts` | `seeds/seedFacilitiesAccounts.js` |
| `npm run seed:test-data` | `seeds/seedTestData.js` |
| `npm run seed:utility-readings` | `seeds/seedUtilityReadings.js` |
| `npm run seed:locations` | `seeds/seedLocations.js` |
| `npm run seed:nct-rooms` | `seeds/seedNctRooms.js` |
| `npm run seed:a5-classrooms` | `seeds/seedA5Classrooms.js` |
| `npm run seed:a1-rooms` | `seeds/seedA1Rooms.js` |
| `npm run seed:cau-giay-rooms` | `seeds/seedCauGiayRooms.js` |
| `npm run seed:cau-giay-managers` | `seeds/seedCauGiayManagers.js` |

Hai script còn lại chạy trực tiếp từ `backend`: `node seeds/seed.js` và `node seeds/seed250TestResidents.js`.

Với lệnh npm có tham số, truyền sau `--`, ví dụ `npm run seed:utility-readings -- --period=2026-12`. Các script giữ nguyên hành vi và tham số; xem nội dung từng script trước khi tạo dữ liệu.
