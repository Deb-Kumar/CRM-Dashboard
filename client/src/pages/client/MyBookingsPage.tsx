import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, XCircle } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { extractErrorMessage } from '../../services/api';
import { useToast } from '../../hooks/useToast';
import { formatDateTime, formatINR } from '../../utils/format';
import { Badge, Button, Input, Label, Modal } from '../../components/ui/Primitives';
import { DataTable, PageHeader, StatusBadge } from '../../components/common/CommonComponents';

export function MyBookingsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['my-bookings', page],
    queryFn: () => crmApi.getBookings({ page, limit: 15 })
  });

  const cancelMutation = useMutation({
    mutationFn: () => crmApi.cancelBooking(cancelTarget._id, cancelReason),
    onSuccess: (res) => {
      toast({
        type: 'info',
        title: 'Request cancelled and reserved spending power released'
      });
      qc.invalidateQueries({ queryKey: ['my-bookings'] });
      qc.invalidateQueries({ queryKey: ['my-wallet'] });
      setCancelTarget(null);
      setCancelReason('');
    },
    onError: (err) => toast({ type: 'error', title: 'Error', message: extractErrorMessage(err) })
  });

  const getPurposeSummary = (b: any) => {
    if (b.remarks) return b.remarks;
    if (b.serviceDetails?.remarks) return b.serviceDetails.remarks;
    if (b.bookingType === 'HOTEL') {
      return `${b.serviceDetails?.hotelName || 'Hotel'} (${b.serviceDetails?.city || ''})`;
    }
    if (b.bookingType === 'FLIGHT') {
      return `${b.serviceDetails?.origin || ''} → ${b.serviceDetails?.destination || ''}`;
    }
    return b.serviceDetails?.category || 'General Spend';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Fund Requests & Usage"
        description="Track your fund usage requests, remarks, approvals, company account disbursements, and cancellations."
        actions={
          <Link to="/client/spend-request">
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Use Funds
            </Button>
          </Link>
        }
      />

      <DataTable
        isLoading={isLoading}
        data={data?.data || []}
        meta={data?.meta}
        onPageChange={setPage}
        keyExtractor={(b: any) => b._id}
        emptyTitle="No fund usage requests yet"
        emptyDescription="Use the Use Funds page to submit a request against your spending power."
        columns={[
          {
            key: 'code',
            header: 'Request #',
            render: (b: any) => <span className="font-mono text-xs font-semibold">{b.bookingCode}</span>
          },
          {
            key: 'type',
            header: 'Category',
            render: (b: any) => (
              <Badge variant="outline">
                {b.serviceDetails?.category || b.bookingType}
              </Badge>
            )
          },
          {
            key: 'remarks',
            header: 'Remarks / Purpose',
            className: 'min-w-[240px]',
            render: (b: any) => (
              <div>
                <p className="text-sm text-foreground">{getPurposeSummary(b)}</p>
                {b.supplierDetails?.supplierName && (
                  <p className="text-xs text-muted-foreground">
                    Payee: {b.supplierDetails.supplierName}
                  </p>
                )}
              </div>
            )
          },
          {
            key: 'amt',
            header: 'Amount',
            render: (b: any) => (
              <span className="font-semibold tabular-nums">{formatINR(b.clientChargeMinor)}</span>
            )
          },
          {
            key: 'status',
            header: 'Status',
            render: (b: any) => <StatusBadge status={b.bookingStatus} />
          },
          {
            key: 'date',
            header: 'Requested',
            render: (b: any) => formatDateTime(b.createdAt)
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (b: any) =>
              ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'CONFIRMED'].includes(b.bookingStatus) ? (
                <Button size="sm" variant="destructive" onClick={() => setCancelTarget(b)}>
                  <XCircle className="h-3.5 w-3.5" />
                  Cancel
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              )
          }
        ]}
      />

      <Modal open={!!cancelTarget} onClose={() => setCancelTarget(null)} title={`Cancel ${cancelTarget?.bookingCode}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            cancelMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label>Cancellation Reason</Label>
            <Input
              required
              minLength={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Keep Request
            </Button>
            <Button type="submit" variant="destructive" disabled={cancelMutation.isPending}>
              Confirm Cancellation
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
