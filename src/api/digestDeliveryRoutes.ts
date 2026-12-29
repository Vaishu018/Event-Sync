import { Express, NextFunction, Request, Response } from "express";
import { PosterDeliveryPayload } from "../delivery/deliveryChannel.js";
import { DeliveryService } from "../delivery/deliveryService.js";
import { DigestService } from "../digestService.js";
import { PosterApprovalNotFoundError } from "../posterApprovalRepository.js";
import { EmployeeRepository } from "../repository.js";

export interface DigestDeliveryRouteDeps {
  digestService: DigestService;
  deliveryService: DeliveryService | null;
  employees: EmployeeRepository;
}

/**
 * Wires "Approve" (dashboard or /digest.html) directly to delivery, so HR
 * doesn't need the separate `npm run deliver` CLI step for a one-off send.
 * Mounted independently of createApp's plain /digest/.../approve route
 * (approval-only, still used by the CLI/scheduler/tests) -- this is an
 * additive endpoint, nothing existing changes behavior.
 */
export function mountDigestDeliveryRoutes(app: Express, deps: DigestDeliveryRouteDeps): void {
  const { digestService, deliveryService, employees } = deps;

  app.post("/digest/:date/:employeeId/approve-and-send", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { date, employeeId } = req.params as { date: string; employeeId: string };
      const actor = (req.body as { actor?: unknown } | undefined)?.actor;
      if (typeof actor !== "string" || actor.trim().length === 0) {
        res.status(400).json({ error: "actor is required in the request body" });
        return;
      }

      const approval = await digestService.approve(date, employeeId, actor);

      if (!deliveryService) {
        res.json({ approval, deliveries: [], deliveryError: "No delivery channel is configured on the server." });
        return;
      }

      const employee = await employees.findById(employeeId);
      const payload: PosterDeliveryPayload = {
        date,
        employeeId,
        employeeName: employee?.fullName ?? "(unknown employee)",
        department: employee?.department ?? null,
        posterPath: approval.posterPath,
      };
      const deliveries = await deliveryService.deliverApprovedForDate([payload], { concurrency: 1 });
      res.json({ approval, deliveries });
    } catch (err) {
      if (err instanceof PosterApprovalNotFoundError) {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  });
}
