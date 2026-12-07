import request from '@/utils/request';

export type Mass = number | string;
export type Id = string;
export interface Page<T> { rows: T[]; total: number }
export interface Choice { id: Id; name: string; code?: string; specification?: string }
export interface Catalog { facilities: Choice[]; materials: Choice[]; mixes: Choice[] }
export interface Component {
  materialId: Id;
  materialName?: string;
  bin: string;
  targetPct: number;
  tolerancePct: number;
}
export interface Recipe {
  id: Id;
  code: string;
  revision: number;
  status: 'DRAFT' | 'ACTIVE' | 'RETIRED';
  facility_id_text: Id;
  mix_id_text: Id;
  facility_name: string;
  mix_name: string;
  temp_min: number;
  temp_max: number;
  components: Component[];
  created_by: number | string;
  updated_by?: number | string;
  published_by?: number | string;
  published_at?: string;
}
export interface Task {
  id: Id;
  recipe_id: Id;
  order_no: string;
  status: 'PLANNED' | 'RUNNING' | 'COMPLETED' | 'CANCELLED';
  customer: string;
  project: string;
  destination: string;
  recipe_code: string;
  recipe_revision: number;
  mix_name: string;
  facility_name: string;
  planned_at: string;
  planned_kg: Mass;
  started_at?: string;
  ended_at?: string;
  end_note?: string;
}
export interface Progress {
  batch_count: number;
  pending_count: number;
  open_tickets: number;
  produced_kg: Mass;
  qualified_kg: Mass;
  rejected_kg: Mass;
  shipped_kg: Mass;
  unshipped_kg: Mass;
}
export interface TaskDetail {
  task: Task;
  recipe: Pick<Recipe, 'temp_min' | 'temp_max' | 'components'>;
  totals: Progress;
}
export interface Actual {
  bin: string;
  materialName: string;
  actualKg: Mass;
  actualPct: Mass;
  targetPct: Mass;
  tolerancePct: Mass;
  deviationPct: Mass;
  pass: boolean;
}
export interface Batch {
  id: Id;
  event_id: string;
  batch_no: string;
  source: 'MANUAL' | 'DEVICE';
  produced_at: string;
  output_kg: Mass;
  remaining_kg: Mass;
  temperature: Mass;
  process_pass: boolean | number;
  readings: Actual[];
  result?: 'PASS' | 'FAIL';
  sample_no?: string;
  report_no?: string;
  inspection_note?: string;
  attachment_url?: string;
  inspected_by?: number | string;
  inspected_at?: string;
}
export interface AlertRow {
  id: Id;
  category: 'BATCH_DEVIATION' | 'RECIPE_MISMATCH' | 'LOW_STOCK' | string;
  severity: 'HIGH' | 'WARN' | string;
  facility_id?: Id;
  facility_name?: string;
  ref_type: string;
  ref_id: string;
  title: string;
  detail: string;
  status: 'OPEN' | 'ACKED';
  created_at: string;
  ack_by?: number | string;
  ack_at?: string;
  ack_note?: string;
}
export interface StationConfig {
  shiftMode: 'THREE_SHIFT' | 'TWO_SHIFT_08_20';
  allowNegativeStock: boolean;
}
export interface MaterialThreshold {
  material_id: Id;
  material_name: string;
  specification?: string;
  silo_name?: string;
  min_kg: Mass;
  updated_at?: string;
}
export interface DeviceAccessRow {
  facility_id: Id;
  facility_name: string;
  facility_number?: string;
  user_id: Id;
  user_name: string;
  nick_name?: string;
}
export interface TenantUser {
  user_id: Id;
  user_name: string;
  nick_name?: string;
}
export interface Ticket {
  id: Id;
  ticket_no: string;
  vehicle: string;
  driver: string;
  status: 'QUEUED' | 'TARED' | 'WEIGHED' | 'RELEASED' | 'CANCELLED';
  tare_kg?: Mass;
  gross_kg?: Mass;
  tare_event_id?: string;
  gross_event_id?: string;
  net_kg?: Mass;
  tare_at?: string;
  gross_at?: string;
  ended_by?: number | string;
  ended_at?: string;
  cancel_note?: string;
}
export interface TicketDetail {
  ticket: Ticket;
  printIssueCount?: number;
  allocations: { batch_id: Id; batch_no: string; produced_at: string; sample_no: string; report_no: string; allocated_kg: Mass }[];
}
export type DailyRow = Pick<Task, 'id' | 'order_no' | 'project' | 'customer' | 'facility_name' | 'mix_name' | 'planned_kg'>
  & Pick<Progress, 'produced_kg' | 'shipped_kg' | 'batch_count'> & { ticket_count: number };
export interface Stock {
  balance: { material_id: Id; material_name: string; balance_kg: Mass }[];
  ledger: Page<{ id: Id; material_name: string; delta_kg: Mass; source: string; reference_no: string;
    supplier?: string; note?: string; created_at: string }>;
}

const base = '/asphalt-mes';
export async function mesGet<T>(path: string, params?: object): Promise<T> {
  const response = await request<unknown, { data: T }>({ url: base + path, method: 'get', params });
  return response.data;
}

export async function mesSave<T = void>(path: string, data: object = {}, method: 'post' | 'put' = 'post'): Promise<T> {
  const response = await request<unknown, { data: T }>({ url: base + path, method, data, headers: { repeatSubmit: false } });
  return response.data;
}

export async function mesDelete<T = void>(path: string): Promise<T> {
  const response = await request<unknown, { data: T }>({ url: base + path, method: 'delete', headers: { repeatSubmit: false } });
  return response.data;
}

export const statusLabel: Record<string, string> = {
  DRAFT: '待审核', ACTIVE: '已发布', RETIRED: '已停用',
  PLANNED: '已排产', RUNNING: '生产中', COMPLETED: '已完工', CANCELLED: '已作废',
  QUEUED: '已排队', TARED: '已录皮重', WEIGHED: '待放行', RELEASED: '已放行',
  PASS: '合格', FAIL: '不合格', PENDING: '待质检',
  OPEN: '待处置', ACKED: '已处置',
  BATCH_DEVIATION: '工艺超限', RECIPE_MISMATCH: '配方回读不一致', LOW_STOCK: '库存预警',
  BATCH: '盘次消耗', RECEIPT: '进场入库', ADJUSTMENT: '盘点调整', DEVICE: '设备采集', MANUAL: '人工录入'
};
export const quantity = (value?: Mass | null) =>
  value == null ? '—' : Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 3 });
export const dateTime = (value?: string | null) => value ? value.replace('T', ' ').slice(0, 19) : '—';
