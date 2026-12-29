import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { WorkspaceModule } from "../workspace/workspace.module";
import { PropertyController } from "./property.controller";
import { PropertyService } from "./property.service";

@Module({
  imports: [PrismaModule, AuthModule, WorkspaceModule],
  controllers: [PropertyController],
  providers: [PropertyService],
})
export class PropertyModule {}
