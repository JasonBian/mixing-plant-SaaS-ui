import { mesGet, mesSave, Page, Ticket, TicketDetail, Task, Mass } from './index';

export type Direction = 'IN' | 'OUT';
export type Kind = 'SUPPLIER' | 'DRIVER' | 'VEHICLE' | 'FLEET' | 'RATE';
export interface DirectoryRow {
  code: string; name: string; contact?: string; phone?: string; fleet_code?: string;
  rate_per_tonne?: Mass; note?: string; active: boolean | number;
}
export interface ScaleTicket extends Omit<Ticket, 'status'> {
  status: Ticket['status'] | 'GROSSED' | 'RECEIVED'; task_id?: string; facility_name?: string;
  material_name?: string; supplier?: string; lot_no?: string; order_no?: string; project?: string; mix_name?: string;
  fleet_name?: string; rate_per_tonne?: Mass; end_note?: string; created_at: string;
}
export interface ScaleDetail {
  ticket: ScaleTicket; allocations: TicketDetail['allocations']; task?: Task; printIssueCount: number;
  corrections: {original_vehicle:string; corrected_vehicle:string; changed_at:string; changed_by:Mass; reason:string}[];
}
export interface PrintIssue {
  ticket_id: string; direction: Direction; issue_no: number; issued_by: Mass; issued_at: string;
  ticket_no: string; vehicle: string; reason?: string;
}
export interface CustomerOrder {
  id: string; order_no: string; contract_no?: string; status: string; customer: string;
  project: string; destination: string; mix_id_text: string; mix_name: string; ordered_kg: Mass;
  requested_at: string; scheduled_kg: Mass; shipped_kg: Mass; decision_note?: string;
}
export interface TransferRow {
  id: string; status: string; order_no: string; original_line: string; destination_line: string;
  recipe_code: string; reason: string; review_note?: string; replacement_task_id?: string;
}
export interface ReturnRow {
  id: string; status: string; reference_no: string; ticket_no: string; vehicle: string; returned_kg: Mass;
  customer: string; project: string; reason: string; evidence_no: string; review_note?: string;
}

export const stationGet = <T>(path: string, params?: object) => mesGet<T>('/station' + path, params);
export const stationSave = <T = void>(path: string, data?: object, method?: 'post' | 'put') => mesSave<T>('/station' + path, data, method);

export async function allPages<T>(load: (page: number) => Promise<Page<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const result = await load(page);
    rows.push(...result.rows);
    if (rows.length >= Number(result.total) || result.rows.length === 0) return rows;
  }
}

export const stationLabel: Record<string, string> = {
  IN: '原料进厂', OUT: '成品出厂', GROSSED: '待回皮', RECEIVED: '已入库',
  BOOKED: '预约', SUBMITTED: '待审核', APPROVED: '已通过', REJECTED: '已驳回', PENDING: '待审核',
  SUPPLIER: '供应商', DRIVER: '司机', VEHICLE: '车辆', FLEET: '车队', RATE: '运价'
};

export function downloadCsv<T>(filename: string, rows: T[], columns: { label: string; read: (row: T) => unknown }[]) {
  function cell(value: unknown) {
    const text = String(value ?? '');
    const trimmed = text.trimStart();
    const looksLikeNumber = /^[+-]?\d+(?:\.\d+)?$/.test(trimmed);
    const escaped = /^[\r\n\t]/.test(text) || (/^[=+\-@]/.test(trimmed) && !looksLikeNumber) ? "'" + text : text;
    return '"' + escaped.replace(/"/g, '""') + '"';
  }
  const lines = [columns.map(column => cell(column.label)).join(','),
    ...rows.map(row => columns.map(column => cell(column.read(row))).join(','))];
  const url = URL.createObjectURL(new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename + '.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printSheet(popup: Window, sheet: HTMLElement, heading: string, issueNo?: number) {
  popup.opener = null;
  popup.document.title = heading;
  const style = popup.document.createElement('style');
  style.textContent = 'body{font:14px sans-serif;margin:20px;color:#111}h2{text-align:center}dl{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:8px}dd{margin:0}table{border-collapse:collapse;width:100%}th,td{border:1px solid #777;padding:6px;text-align:left}';
  popup.document.head.append(style);
  const content = popup.document.importNode(sheet, true);
  if (issueNo) {
    const stamp = popup.document.createElement('p');
    stamp.textContent = issueNo === 1 ? '首打' : '补打 · 第 ' + issueNo + ' 次';
    content.append(stamp);
  }
  popup.document.body.append(content);
  popup.focus();
  popup.print();
}
