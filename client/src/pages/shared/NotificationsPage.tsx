import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { crmApi } from '../../services/crmApi';
import { formatDateTime } from '../../utils/format';
import { Badge, Button, Card, CardContent } from '../../components/ui/Primitives';
import { EmptyState, LoadingState, PageHeader } from '../../components/common/CommonComponents';

export function NotificationsPage() {
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => crmApi.getNotifications({ limit: 50 })
  });

  const markOne = useMutation({
    mutationFn: (id: string) => crmApi.markNotificationRead(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    }
  });

  const markAll = useMutation({
    mutationFn: () => crmApi.markAllNotificationsRead(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    }
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Role-aware alerts for deposits, requests, payouts, and credit limits."
        actions={
          <Button variant="outline" size="sm" onClick={() => markAll.mutate()}>
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        }
      />

      {isLoading ? (
        <LoadingState />
      ) : !(data?.data || []).length ? (
        <EmptyState title="You're all caught up" description="No notifications at the moment." />
      ) : (
        <div className="space-y-2.5">
          {data.data.map((n: any) => (
            <Card key={n._id} className={!n.isRead ? 'border-primary/40 bg-primary/5' : ''}>
              <CardContent className="flex items-start justify-between gap-4 p-4">
                <div className="flex items-start gap-3">
                  <Bell className="mt-0.5 h-4 w-4 text-primary shrink-0" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{n.title}</span>
                      {!n.isRead && <Badge variant="default">New</Badge>}
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">{n.message}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(n.createdAt)}</p>
                  </div>
                </div>
                {!n.isRead && (
                  <Button size="sm" variant="ghost" onClick={() => markOne.mutate(n._id)}>
                    Mark read
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
