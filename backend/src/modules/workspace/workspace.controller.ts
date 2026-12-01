import { Controller, Inject } from "@nestjs/common";
import { WorkspaceService } from "./workspace.service";

@Controller("workspace")
export class WorkspaceController {
  constructor(@Inject(WorkspaceService) readonly service: WorkspaceService) {}
}
