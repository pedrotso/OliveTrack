import { Controller, Inject } from "@nestjs/common";
import { AttendanceService } from "./attendance.service";

@Controller("attendance")
export class AttendanceController {
  constructor(@Inject(AttendanceService) readonly service: AttendanceService) {}
}
