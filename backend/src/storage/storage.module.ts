import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthModule } from "../modules/auth/auth.module";
import { WorkspaceModule } from "../modules/workspace/workspace.module";
import { FileAccessService } from "./file-access.service";
import { FILE_STORE, type FileStore } from "./file-store";
import { FileIntakeService } from "./file-intake.service";
import { FileIntegrityService } from "./file-integrity.service";
import { FileRetrievalService } from "./file-retrieval.service";
import { FilesController } from "./files.controller";
import { LocalFileStore } from "./local-file-store";
import { PrismaStoredFileRepository } from "./prisma-stored-file.repository";
import { STORED_FILE_REPOSITORY } from "./stored-file.repository";

export function createFileStore(config: Pick<ConfigService, "get">): FileStore {
  const driver = config.get<string>("FILE_STORAGE_DRIVER") ?? "local";
  if (driver === "local") {
    return new LocalFileStore(config.get<string>("FILE_STORAGE_DIR") ?? ".storage");
  }
  throw new Error(`Unsupported FILE_STORAGE_DRIVER "${driver}". Supported: local.`);
}

/** Private file storage shared by the feature modules (documents, deliveries). */
@Global()
@Module({
  imports: [AuthModule, WorkspaceModule],
  controllers: [FilesController],
  providers: [
    { provide: FILE_STORE, useFactory: createFileStore, inject: [ConfigService] },
    { provide: STORED_FILE_REPOSITORY, useClass: PrismaStoredFileRepository },
    FileAccessService,
    FileIntegrityService,
    FileIntakeService,
    FileRetrievalService,
  ],
  exports: [FILE_STORE, STORED_FILE_REPOSITORY, FileIntegrityService, FileIntakeService, FileRetrievalService],
})
export class StorageModule {}
