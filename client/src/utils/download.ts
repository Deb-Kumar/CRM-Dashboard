import { api } from '../services/api';

export async function downloadReportFile(
  reportType: string,
  format: 'csv' | 'xlsx' | 'pdf',
  params: Record<string, string | undefined> = {}
) {
  const res = await api.get(`/reports/${reportType}`, {
    params: { ...params, format },
    responseType: 'blob'
  });

  const blob = new Blob([res.data], {
    type: String(res.headers['content-type'] || 'application/octet-stream')
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${reportType}-${new Date().toISOString().slice(0, 10)}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
