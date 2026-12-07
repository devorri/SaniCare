import type {
  ActivityLog,
  MachineTelemetry,
  Product,
  TopUpRequest,
  User,
} from '../types';

export const SANICARE_GCASH_ACCOUNT = {
  accountName: 'SaniCare Health Vendo Inc.',
  mobileNumber: '0917-842-9910',
  merchantCode: 'SC-VENDO-01',
};

export function createSampleGcashReceiptDataUrl(params: {
  amount: number;
  refNo: string;
  senderName: string;
  senderMobile: string;
  dateStr: string;
}): string {
  const { amount, refNo, senderName, senderMobile, dateStr } = params;
  const formattedAmt = `PHP ${amount.toFixed(2)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="580" viewBox="0 0 420 580">
    <rect width="420" height="580" rx="10" fill="#FAFAFA" stroke="#E5E5E5" stroke-width="2"/>
    <rect width="420" height="124" rx="10" fill="#0A0A0A"/>
    <rect y="114" width="420" height="10" fill="#0A0A0A"/>
    <circle cx="210" cy="44" r="20" fill="#FFFFFF"/>
    <path d="M200 44 L207 51 L221 37" stroke="#0A0A0A" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="210" y="88" font-family="Arial, sans-serif" font-size="17" font-weight="700" fill="#FFFFFF" text-anchor="middle">GCash Payment Receipt</text>
    <text x="210" y="108" font-family="Arial, sans-serif" font-size="12" fill="#A3A3A3" text-anchor="middle">Express Send Confirmed</text>

    <rect x="20" y="146" width="380" height="410" rx="8" fill="#FFFFFF" stroke="#E5E5E5" stroke-width="1.5"/>
    <text x="210" y="182" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#737373" text-anchor="middle">RECIPIENT</text>
    <text x="210" y="206" font-family="Arial, sans-serif" font-size="16" font-weight="700" fill="#0A0A0A" text-anchor="middle">${SANICARE_GCASH_ACCOUNT.accountName}</text>
    <text x="210" y="227" font-family="monospace" font-size="13" fill="#404040" text-anchor="middle">${SANICARE_GCASH_ACCOUNT.mobileNumber}</text>

    <line x1="42" y1="248" x2="378" y2="248" stroke="#E5E5E5"/>

    <text x="210" y="278" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#737373" text-anchor="middle">AMOUNT PAID</text>
    <text x="210" y="314" font-family="Arial, sans-serif" font-size="30" font-weight="700" fill="#0A0A0A" text-anchor="middle">${formattedAmt}</text>

    <line x1="42" y1="338" x2="378" y2="338" stroke="#E5E5E5"/>

    <text x="42" y="372" font-family="Arial, sans-serif" font-size="12" fill="#737373">Sender</text>
    <text x="378" y="372" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#0A0A0A" text-anchor="end">${senderName}</text>

    <text x="42" y="404" font-family="Arial, sans-serif" font-size="12" fill="#737373">Mobile Number</text>
    <text x="378" y="404" font-family="monospace" font-size="13" font-weight="600" fill="#0A0A0A" text-anchor="end">${senderMobile}</text>

    <text x="42" y="436" font-family="Arial, sans-serif" font-size="12" fill="#737373">Timestamp</text>
    <text x="378" y="436" font-family="Arial, sans-serif" font-size="12" font-weight="600" fill="#0A0A0A" text-anchor="end">${dateStr}</text>

    <rect x="40" y="466" width="340" height="64" rx="6" fill="#F5F5F5" stroke="#D4D4D4"/>
    <text x="210" y="488" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="#737373" text-anchor="middle">13-DIGIT GCASH REFERENCE NO.</text>
    <text x="210" y="514" font-family="monospace" font-size="17" font-weight="700" fill="#0A0A0A" text-anchor="middle">${refNo}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const now = Date.now();
const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();
const daysAgo = (d: number) => new Date(now - d * 86400 * 1000).toISOString();

export const SEED_USERS: User[] = [
  {
    id: 'usr-admin-1',
    fullName: 'SaniCare Clinic Admin',
    identifier: 'admin',
    mobileNumber: '0917-842-9910',
    rfidUid: 'AD:00:00:01',
    password: 'admin123',
    role: 'admin',
    credit: 0,
    status: 'active',
    createdAt: daysAgo(30),
  },
  {
    id: 'usr-member-1',
    fullName: 'Juan Dela Cruz',
    identifier: 'juan.delacruz',
    mobileNumber: '0917-552-1843',
    rfidUid: 'E4:7A:2B:91',
    password: 'password123',
    role: 'user',
    credit: 45,
    status: 'active',
    createdAt: daysAgo(12),
  },
  {
    id: 'usr-member-2',
    fullName: 'Maria Santos',
    identifier: 'maria.santos@campus.edu.ph',
    mobileNumber: '0928-441-7720',
    rfidUid: 'A9:1C:84:3F',
    password: 'password123',
    role: 'user',
    credit: 25,
    status: 'active',
    createdAt: daysAgo(9),
  },
];

export const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod-a1',
    slot: 'A1',
    name: 'Sanitary Pouch',
    category: 'Hygiene',
    description:
      'Individually sealed personal hygiene pouch with disposal bag and cleansing wipes.',
    price: 10,
    stock: 14,
    maxStock: 20,
    unit: '1 Sealed Pouch',
    iconType: 'pouch',
    active: true,
  },
  {
    id: 'prod-a2',
    slot: 'A2',
    name: 'Sanitary Pad',
    category: 'Hygiene',
    description:
      'Individually wrapped, breathable cotton sanitary pad for everyday and emergency care.',
    price: 5,
    stock: 18,
    maxStock: 20,
    unit: '1 Sealed Pad',
    iconType: 'pad',
    active: true,
  },
];

export const SEED_TOPUPS: TopUpRequest[] = [
  {
    id: 'top-1001',
    userId: 'usr-member-2',
    userName: 'Maria Santos',
    userIdentifier: 'maria.santos@campus.edu.ph',
    mobileNumber: '0928-441-7720',
    rfidUid: 'A9:1C:84:3F',
    amount: 50,
    transactionId: '9048271635124',
    receiptDataUrl: createSampleGcashReceiptDataUrl({
      amount: 50,
      refNo: '9048271635124',
      senderName: 'Maria Santos',
      senderMobile: '0928-441-7720',
      dateStr: 'Today, 09:42 AM',
    }),
    receiptFileName: 'gcash_receipt_maria_50.png',
    status: 'pending',
    submittedAt: hoursAgo(1.5),
  },
  {
    id: 'top-1002',
    userId: 'usr-member-1',
    userName: 'Juan Dela Cruz',
    userIdentifier: 'juan.delacruz',
    mobileNumber: '0917-552-1843',
    rfidUid: 'E4:7A:2B:91',
    amount: 60,
    transactionId: '5510293847119',
    receiptDataUrl: createSampleGcashReceiptDataUrl({
      amount: 60,
      refNo: '5510293847119',
      senderName: 'Juan Dela Cruz',
      senderMobile: '0917-552-1843',
      dateStr: 'Yesterday, 03:20 PM',
    }),
    receiptFileName: 'gcash_juan_60.png',
    status: 'approved',
    submittedAt: hoursAgo(22),
    reviewedAt: hoursAgo(21.5),
    reviewedBy: 'admin',
    adminNote: 'Verified against GCash ledger.',
  },
];

export const SEED_LOGS: ActivityLog[] = [
  {
    id: 'log-1',
    timestamp: hoursAgo(1.5),
    type: 'topup_request',
    userId: 'usr-member-2',
    userName: 'Maria Santos',
    rfidUid: 'A9:1C:84:3F',
    amount: 50,
    transactionId: '9048271635124',
    details: 'Submitted GCash top-up request (₱50.00, Ref: 9048271635124).',
  },
  {
    id: 'log-2',
    timestamp: hoursAgo(3),
    type: 'dispense',
    userId: 'usr-member-1',
    userName: 'Juan Dela Cruz',
    rfidUid: 'E4:7A:2B:91',
    amount: -10,
    balanceAfter: 45,
    itemName: 'Sanitary Pouch',
    slot: 'A1',
    details: 'Dispensed Sanitary Pouch (Slot A1) for ₱10.00.',
  },
  {
    id: 'log-3',
    timestamp: hoursAgo(7),
    type: 'dispense',
    userId: 'usr-member-1',
    userName: 'Juan Dela Cruz',
    rfidUid: 'E4:7A:2B:91',
    amount: -5,
    balanceAfter: 55,
    itemName: 'Sanitary Pad',
    slot: 'A2',
    details: 'Dispensed Sanitary Pad (Slot A2) for ₱5.00.',
  },
  {
    id: 'log-4',
    timestamp: hoursAgo(21.5),
    type: 'topup_approved',
    userId: 'usr-member-1',
    userName: 'Juan Dela Cruz',
    rfidUid: 'E4:7A:2B:91',
    amount: 60,
    balanceAfter: 60,
    transactionId: '5510293847119',
    details: 'GCash top-up approved by admin (Ref: 5510293847119). Credited ₱60.00.',
  },
];

export const INITIAL_TELEMETRY: MachineTelemetry = {
  machineId: 'SC-VENDO-01',
  location: 'Campus Health Clinic Lobby',
  online: true,
  rfidReader: 'MFRC522 13.56MHz — Ready',
  temperatureC: 23.4,
  humidityPct: 48,
  wifiSignalPct: 94,
  lastScannedUid: null,
  lastScannedAt: null,
  lastHeartbeat: new Date().toISOString(),
};
