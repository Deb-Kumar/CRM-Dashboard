import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { crmApi } from '../../services/crmApi';
import { formatDateTime } from '../../utils/format';
import { Select } from '../../components/ui/Primitives';
import { DataTable, PageHeader } from '../../components/common/CommonComponents';

export function AuditLogsPage() {
  const [moduleFilter, setModuleFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', moduleFilter, page],
    queryFn: () => crmApi.getAuditLogs({ module: moduleFilter || undefined, page, limit: 20 })
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Immutable Audit Logs"
        description="Complete chronological trail of authentication, financial, booking, and administrative events."
        actions={
          <Select
            className="w-48"
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Modules</option>
            <option value="AUTH">Auth</option>
            <option value="COMPANY_ACCOUNTS">Company Accounts</option>
            <option value="CLIENTS">Clients</option>
            <option value="DEPOSITS">Deposits</option>
            <option value="BOOKINGS">Bookings</option>
            <option value="BOOKING_PAYMENTS">Booking Payments</option>
            <option value="APPROVALS">Approvals</option>
            <option value="USERS">Users</option>
            <option value="SETTINGS">Settings</option>
          </Select>
        }
      />

      <DataTable
        isLoading={isLoading}
        data={data?.data || []}
        meta={data?.meta}
        onPageChange={setPage}
        keyExtractor={(l: any) => l._id}
        emptyTitle="No audit events"
        columns={[
          { key: 'time', header: 'Timestamp', render: (l: any) => formatDateTime(l.createdAt) },
          {
            key: 'actor',
            header: 'User',
            render: (l: any) => (
              <div>
                <div className="text-xs font-medium">{l.userId?.name || 'System'}</div>
                <div className="text-[11px] text-muted-foreground">{l.userRole}</div>
              </div>
            )
          },
          { key: 'mod', header: 'Module', render: (l: any) => <span className="font-mono text-xs">{l.module}</span> },
          { key: 'act', header: 'Action', render: (l: any) => <span className="text-xs font-semibold">{l.action}</span> },
          {
            key: 'ent',
            header: 'Entity',
            render: (l: any) => (
              <span className="font-mono text-xs">{l.entityType}:{l.entityId?.slice(-6)}</span>
            )
          },
          { key: 'reason', header: 'Reason / Details', render: (l: any) => l.reason || '—' }
        ]}
      />
    </div>
  );
}
