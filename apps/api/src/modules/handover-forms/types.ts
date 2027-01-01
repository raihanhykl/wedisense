import type { prisma } from '../../lib/prisma.js';
import type { HandoverFormStatus, HandoverType } from '@prisma/client';

export type PrismaTransactionClient = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

export interface HandoverFormListFilters {
  search?: string;
  status?: HandoverFormStatus[];
  handoverType?: HandoverType;
  dateFrom?: Date;
  dateTo?: Date;
}

/**
 * Party identity frozen onto the form at creation time and stored in
 * `partySnapshot`. The PDF reads from here, never from the live User rows —
 * a signed document must keep naming whoever actually signed it, even after
 * a rename, a role change, or a soft delete.
 */
export interface PartySnapshotEntry {
  userId: string;
  name: string;
  employeeId: string;
  /** Null for employees without an email (plain employee records). */
  email: string | null;
  /** Printed under the signature. Absent on forms made before it was recorded. */
  jobPosition?: string | null;
}

export interface PartySnapshot {
  itOfficer: PartySnapshotEntry | null;
  fromUser: PartySnapshotEntry | null;
  toUser: PartySnapshotEntry | null;
  acknowledgedBy: PartySnapshotEntry | null;
  fromLocationName: string | null;
  toLocationName: string | null;
}

/** An employee who can receive (or return) assets, with what they hold now. */
export interface HandoverCandidate {
  id: string;
  name: string;
  employeeId: string;
  jobPosition: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'RESIGNED';
  assets: Array<{
    id: string;
    assetNumber: string;
    name: string;
    serialNumber: string | null;
    condition: string;
    category: string;
    /** The letter with which the current holder accepted this asset, if any. */
    letter: { id: string; formNumber: string } | null;
  }>;
}

/** The letter behind an ownership change made on the asset's edit page. */
export interface TransferLetter {
  id: string;
  formNumber: string;
  status: HandoverFormStatus;
}
