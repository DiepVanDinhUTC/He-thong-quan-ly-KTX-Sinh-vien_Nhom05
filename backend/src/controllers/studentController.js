const syncStudentService = require('../services/syncStudentService');
const prisma = require('../config/prisma');
const { deriveStudentHousingStatus } = require('../services/studentHousingStatus');
const { isPriorityStudent, sortByStudentPriority } = require('../services/studentPriority');
const { TEMPORARY_RESIDENCE_STATUSES, temporaryResidenceTransitions } = require('../services/temporaryResidenceStatus');

const editableFields = [
    'hoTen', 'ngaySinh', 'gioiTinh', 'lop', 'nienKhoa', 'khoa', 'cccd',
    'phone', 'email', 'dienUuTien'
];
const requiredFields = ['maSV', ...editableFields.filter((field) => field !== 'dienUuTien')];

const pickStudentFields = (body) => Object.fromEntries(
    editableFields
        .filter((field) => body[field] !== undefined)
        .map((field) => [field, body[field]])
);

const validCohorts = ['K62', 'K63', 'K64', 'K65', 'K66', 'K67'];
const invalidCohort = (body) => body.nienKhoa !== undefined && !validCohorts.includes(body.nienKhoa);
const activeHousingStatuses = ['ACTIVE', 'PENDING_PAYMENT'];
const housingContractFilter = (buildingScope) => ({
    trangThai: { in: activeHousingStatuses },
    ...(buildingScope === null ? {} : { phong: { is: { maToaNha: { in: buildingScope } } } })
});
const presentStudent = (student) => ({
    ...student,
    isPriority: isPriorityStudent(student),
    trangThaiNoiTru: deriveStudentHousingStatus(student.hopDongs || [], Boolean(student.dangKyKTXs?.length))
});

exports.syncData = async (req, res) => {
    try {
        const result = await syncStudentService.syncStudentsFromSis();
        return res.status(200).json({
            success: true,
            message: `Đã đồng bộ từ trường ${result.count} hồ sơ sinh viên thành công${result.createdAccounts ? `, tạo ${result.createdAccounts} tài khoản mới` : ''}.`,
            data: result
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.getAllStudents = async (req, res) => {
    try {
        const where = req.buildingScope === null ? undefined : {
            hopDongs: { some: housingContractFilter(req.buildingScope) }
        };
        const students = await prisma.sinhVien.findMany({
            where,
            orderBy: { maSV: 'desc' },
            include: {
                hopDongs: { where: housingContractFilter(req.buildingScope), include: { phong: true }, orderBy: { ngayTao: 'desc' }, take: 1 },
                dangKyKTXs: { where: { trangThai: 'PENDING' }, select: { maDangKy: true }, take: 1 }
            }
        });
        return res.status(200).json({ success: true, data: sortByStudentPriority(students).map(presentStudent) });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Lỗi khi lấy danh sách sinh viên', error: error.message });
    }
};

exports.getStudentById = async (req, res) => {
    try {
        const student = await prisma.sinhVien.findUnique({
            where: { maSV: req.params.id },
            include: {
                hopDongs: { where: housingContractFilter(req.buildingScope), include: { phong: true }, orderBy: { ngayTao: 'desc' }, take: 1 },
                dangKyKTXs: { where: { trangThai: 'PENDING' }, select: { maDangKy: true }, take: 1 }
            }
        });
        if (!student) return res.status(404).json({ success: false, message: 'Không tìm thấy sinh viên.' });
        return res.status(200).json({ success: true, data: presentStudent(student) });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Lỗi server', error: error.message });
    }
};

const activeContractFilter = (buildingScope) => ({
    trangThai: 'ACTIVE',
    ...(buildingScope === null ? {} : { phong: { is: { maToaNha: { in: buildingScope || [] } } } })
});

const isFullyPaidContract = (contract) => (
    contract.hoaDons.reduce((total, invoice) => total + Number(invoice.soTien || 0), 0) >= Number(contract.tongTien)
);

// A student enters the temporary-residence queue only after an active contract
// has a full payment receipt. Contract status alone is not sufficient.
exports.getTemporaryResidenceStudents = async (req, res) => {
    const requestedStatus = req.query.status;
    if (requestedStatus && !Object.values(TEMPORARY_RESIDENCE_STATUSES).includes(requestedStatus)) {
        return res.status(400).json({ success: false, message: 'Trạng thái đăng ký tạm trú không hợp lệ.' });
    }

    try {
        const students = await prisma.sinhVien.findMany({
            where: {
                hopDongs: { some: activeContractFilter(req.buildingScope) }
            },
            include: {
                hopDongs: {
                    where: activeContractFilter(req.buildingScope),
                    include: {
                        phong: { include: { toaNha: { select: { tenToaNha: true } } } },
                        hoaDons: { select: { soTien: true, ngayThanhToan: true } },
                        dangKyTamTru: true
                    },
                    orderBy: { ngayTao: 'desc' }
                }
            },
            orderBy: { hoTen: 'asc' }
        });

        const data = students.flatMap((student) => {
            const paidContract = student.hopDongs.find(isFullyPaidContract);
            if (!paidContract) return [];
            const status = paidContract.dangKyTamTru?.trangThai || TEMPORARY_RESIDENCE_STATUSES.NOT_REGISTERED;
            if (requestedStatus && status !== requestedStatus) return [];
            return [{
                maSV: student.maSV,
                hoTen: student.hoTen,
                ngaySinh: student.ngaySinh,
                gioiTinh: student.gioiTinh,
                lop: student.lop,
                khoa: student.khoa,
                cccd: student.cccd,
                phone: student.phone,
                email: student.email,
                trangThaiTamTru: status,
                hopDong: {
                    maHopDong: paidContract.maHopDong,
                    ngayBatDau: paidContract.ngayBatDau,
                    ngayKetThuc: paidContract.ngayKetThuc,
                    tongTien: paidContract.tongTien,
                    ngayThanhToan: paidContract.hoaDons[0]?.ngayThanhToan || null,
                    phong: paidContract.phong
                }
            }];
        });

        return res.status(200).json({ success: true, data });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Không thể tải danh sách đăng ký tạm trú.', error: error.message });
    }
};

exports.updateTemporaryResidenceStatus = async (req, res) => {
    const { status } = req.body || {};
    if (!Object.values(TEMPORARY_RESIDENCE_STATUSES).includes(status)) {
        return res.status(400).json({ success: false, message: 'Trạng thái đăng ký tạm trú không hợp lệ.' });
    }

    try {
        const student = await prisma.sinhVien.findUnique({
            where: { maSV: req.params.id },
            include: {
                hopDongs: {
                    where: activeContractFilter(req.buildingScope),
                    include: { hoaDons: { select: { soTien: true } }, dangKyTamTru: true },
                    orderBy: { ngayTao: 'desc' }
                }
            }
        });
        if (!student) return res.status(404).json({ success: false, message: 'Không tìm thấy sinh viên.' });

        const paidContract = student.hopDongs.find(isFullyPaidContract);
        if (!paidContract) return res.status(409).json({ success: false, message: 'Sinh viên chưa có hợp đồng nội trú đã thanh toán đầy đủ.' });

        const registration = paidContract.dangKyTamTru;
        const currentStatus = registration?.trangThai || TEMPORARY_RESIDENCE_STATUSES.NOT_REGISTERED;
        const allowedStatuses = temporaryResidenceTransitions[currentStatus] || [];
        if (!allowedStatuses.includes(status)) {
            return res.status(409).json({ success: false, message: 'Không thể chuyển trạng thái tạm trú theo luồng xử lý hiện tại.' });
        }

        if (registration) {
            const updated = await prisma.dangKyTamTru.updateMany({
                where: { maDangKyTamTru: registration.maDangKyTamTru, trangThai: currentStatus },
                data: { trangThai: status }
            });
            if (updated.count !== 1) {
                return res.status(409).json({ success: false, message: 'Trạng thái vừa được cập nhật bởi nhân viên khác. Hãy tải lại danh sách.' });
            }
        } else {
            try {
                await prisma.dangKyTamTru.create({
                    data: { maHopDong: paidContract.maHopDong, trangThai: status }
                });
            } catch (error) {
                if (error.code === 'P2002') {
                    return res.status(409).json({ success: false, message: 'Hồ sơ tạm trú vừa được tạo bởi nhân viên khác. Hãy tải lại danh sách.' });
                }
                throw error;
            }
        }
        return res.status(200).json({
            success: true,
            message: `Đã cập nhật trạng thái tạm trú thành “${status}”.`,
            data: { maSV: student.maSV, maHopDong: paidContract.maHopDong, trangThaiTamTru: status }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Không thể cập nhật trạng thái đăng ký tạm trú.', error: error.message });
    }
};

exports.createStudent = async (req, res) => {
    if (invalidCohort(req.body)) return res.status(400).json({ success: false, message: 'Niên khóa phải nằm trong khoảng K62 đến K67.' });
    const missing = requiredFields.filter((field) => req.body[field] === undefined || req.body[field] === '');
    if (missing.length) {
        return res.status(400).json({ success: false, message: `Thiếu thông tin bắt buộc: ${missing.join(', ')}` });
    }

    try {
        const student = await prisma.sinhVien.create({
            data: { maSV: req.body.maSV, ...pickStudentFields(req.body) }
        });
        return res.status(201).json({ success: true, message: 'Thêm sinh viên thành công', data: student });
    } catch (error) {
        if (error.code === 'P2002') {
            return res.status(400).json({ success: false, message: 'Mã sinh viên hoặc CCCD đã tồn tại.' });
        }
        return res.status(500).json({ success: false, message: 'Lỗi khi thêm sinh viên', error: error.message });
    }
};

exports.updateStudent = async (req, res) => {
    if (invalidCohort(req.body)) return res.status(400).json({ success: false, message: 'Niên khóa phải nằm trong khoảng K62 đến K67.' });
    try {
        const student = await prisma.sinhVien.update({
            where: { maSV: req.params.id },
            data: pickStudentFields(req.body)
        });
        return res.status(200).json({ success: true, message: 'Cập nhật thành công', data: student });
    } catch (error) {
        if (error.code === 'P2025') return res.status(404).json({ success: false, message: 'Không tìm thấy sinh viên.' });
        if (error.code === 'P2002') return res.status(400).json({ success: false, message: 'CCCD đã tồn tại.' });
        return res.status(500).json({ success: false, message: 'Lỗi khi cập nhật thông tin', error: error.message });
    }
};

exports.deleteStudent = async (req, res) => {
    try {
        await prisma.sinhVien.delete({ where: { maSV: req.params.id } });
        return res.status(200).json({ success: true, message: 'Đã xóa hồ sơ sinh viên thành công.' });
    } catch (error) {
        if (error.code === 'P2025') return res.status(404).json({ success: false, message: 'Không tìm thấy sinh viên.' });
        if (error.code === 'P2003') {
            return res.status(409).json({ success: false, message: 'Sinh viên đang có hợp đồng hoặc đăng ký KTX nên không thể xóa.' });
        }
        return res.status(500).json({ success: false, message: 'Lỗi khi xóa hồ sơ', error: error.message });
    }
};
