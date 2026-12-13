import { Receipt, WalletCards } from 'lucide-react';

export const financialSections = [
  { id: 'debts', to: '/financial-dashboard/debts', label: 'Công nợ sinh viên', description: 'Theo dõi mọi khoản còn nợ, gồm các kỳ trước; tra cứu hạn thanh toán và tuổi nợ.', Icon: Receipt },
  { id: 'cash-book', to: '/financial-dashboard/cash-book', label: 'Sổ quỹ & chốt quỹ', description: 'Kiểm kê tiền mặt, theo dõi tiền thực thu chi và lưu biên bản bàn giao tại thời điểm chốt.', Icon: WalletCards },
  {
    id: 'invoices',
    to: '/financial-dashboard/invoices',
    label: 'Hóa đơn & thu phí',
    description: 'Theo dõi phí hợp đồng, lập hóa đơn từ chỉ số CSVC và ghi nhận thu phí.',
    Icon: Receipt,
  },
  {
    id: 'reconciliation',
    to: '/financial-dashboard/reconciliation',
    label: 'Quản lý thu chi',
    description: 'Tra cứu giao dịch, đối soát khoản thu, chi sửa chữa và xác minh trên cùng một sổ thu chi.',
    Icon: WalletCards,
  },
];
