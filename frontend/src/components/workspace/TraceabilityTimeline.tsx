import React from 'react';
import {
  CheckCircle2,
  Clock,
  FlaskConical,
  PackageCheck,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Sprout,
} from 'lucide-react';

interface TraceabilityTimelineProps {
  status: string;
  labCount: number;
  hasExceedance?: boolean;
  batchCode?: string;
}

type NodeState = 'done' | 'active' | 'warn' | 'idle';

export const TraceabilityTimeline: React.FC<TraceabilityTimelineProps> = ({
  status,
  labCount,
  hasExceedance = false,
  batchCode,
}) => {
  const closed = status === 'VERIFIED' || status === 'REJECTED';
  const labState: NodeState =
    labCount > 0 ? (hasExceedance ? 'warn' : 'done') : 'active';
  const reviewState: NodeState =
    status === 'VERIFIED'
      ? 'done'
      : status === 'REJECTED' || status === 'HOLD'
        ? 'warn'
        : labCount > 0
          ? 'active'
          : 'idle';
  const qrState: NodeState = batchCode ? (closed ? 'done' : 'active') : 'idle';

  const steps: {
    key: string;
    label: string;
    note: string;
    state: NodeState;
    Icon: React.ElementType;
  }[] = [
    { key: 'field', label: 'Field', note: 'Parcel linked', state: 'done', Icon: Sprout },
    { key: 'harvest', label: 'Harvest', note: 'Batch logged', state: 'done', Icon: PackageCheck },
    {
      key: 'lab',
      label: 'Lab Assay',
      note:
        labCount > 0
          ? `${labCount} report${labCount > 1 ? 's' : ''}`
          : 'Awaiting',
      state: labState,
      Icon: FlaskConical,
    },
    {
      key: 'review',
      label: 'Review',
      note: status.replace(/_/g, ' '),
      state: reviewState,
      Icon:
        status === 'VERIFIED'
          ? CheckCircle2
          : status === 'HOLD' || status === 'REJECTED'
            ? ShieldAlert
            : status === 'UNDER_REVIEW'
              ? Clock
              : ShieldCheck,
    },
    {
      key: 'qr',
      label: 'Passport',
      note: batchCode ? 'Public QR live' : 'Unissued',
      state: qrState,
      Icon: QrCode,
    },
  ];

  return (
    <ol className="ix-trace-rail" aria-label="Batch traceability lineage">
      {steps.map(({ key, label, note, state, Icon }) => (
        <li key={key} className="ix-trace-node" data-state={state}>
          <span className="ix-trace-dot" aria-hidden="true">
            <Icon size={13} strokeWidth={2.2} />
          </span>
          <span className="ix-trace-label">{label}</span>
          <span className="ix-trace-note">{note}</span>
        </li>
      ))}
    </ol>
  );
};
