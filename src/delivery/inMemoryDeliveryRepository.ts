import { DeliveryRepository } from "./deliveryRepository.js";
import { DeliveryRecord } from "./deliveryTypes.js";

export class InMemoryDeliveryRepository implements DeliveryRepository {
  private records: DeliveryRecord[] = [];

  async create(record: DeliveryRecord): Promise<DeliveryRecord> {
    this.records.push(record);
    return record;
  }

  async listByDateAndEmployee(date: string, employeeId: string): Promise<DeliveryRecord[]> {
    return this.records.filter((r) => r.date === date && r.employeeId === employeeId);
  }

  async listByDate(date: string): Promise<DeliveryRecord[]> {
    return this.records.filter((r) => r.date === date);
  }

  /** Test helper: clears all state between tests. */
  clear(): void {
    this.records = [];
  }
}
