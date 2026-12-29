import { DeliveryRecord } from "./deliveryTypes.js";

export interface DeliveryRepository {
  create(record: DeliveryRecord): Promise<DeliveryRecord>;
  listByDateAndEmployee(date: string, employeeId: string): Promise<DeliveryRecord[]>;
  listByDate(date: string): Promise<DeliveryRecord[]>;
}
