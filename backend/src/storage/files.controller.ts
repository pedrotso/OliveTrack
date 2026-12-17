import {
  BadRequestException,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  PayloadTooLargeException,
  Post,
  Req,
  StreamableFile,
  UnauthorizedException,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import { memoryStorage } from "multer";
import { attachmentDisposition } from "./content-disposition";
import { FileIntakeService } from "./file-intake.service";
import { FileRetrievalService } from "./file-retrieval.service";
import { FileValidationError, MAX_UPLOAD_BYTES } from "./file-validation";

/**
 * Account and workspace scope that the P4.1 access guard places on the request after checking
 * the session, membership and grant. The browser never supplies it directly.
 */
export interface AccessScope {
  workspaceId: string;
  userId: string;
}

export type ScopedRequest = Request & { accessScope?: AccessScope };

/** Until the P4.1 guard sets the scope, no request is authorised to store or read files. */
function requireScope(request: ScopedRequest): AccessScope {
  if (!request.accessScope) throw new UnauthorizedException();
  return request.accessScope;
}

@Controller("files")
export class FilesController {
  constructor(
    @Inject(FileIntakeService) private readonly intake: FileIntakeService,
    @Inject(FileRetrievalService) private readonly retrieval: FileRetrievalService,
  ) {}

  @Post()
  @HttpCode(201)
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      // Multer stops reading past the limit and Nest answers 413 Payload Too Large.
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
      // Browsers send filenames as UTF-8; the Multer default (latin1) would corrupt names such as "Nuñez".
      defParamCharset: "utf8",
    }),
  )
  async upload(@Req() request: ScopedRequest, @UploadedFile() file: Express.Multer.File | undefined) {
    const scope = requireScope(request);
    if (!file) throw new BadRequestException("Send the file in the multipart field 'file'.");

    try {
      const stored = await this.intake.accept({
        workspaceId: scope.workspaceId,
        userId: scope.userId,
        originalFilename: file.originalname,
        content: file.buffer,
      });
      // The storage key stays internal; clients refer to the stored file by its id.
      return {
        storedFileId: stored.id,
        originalFilename: stored.originalFilename,
        mediaType: stored.mediaType,
        byteSize: stored.byteSize,
        contentHash: stored.contentHash,
      };
    } catch (e) {
      if (e instanceof FileValidationError) {
        if (e.reason === "too_large") throw new PayloadTooLargeException(e.message);
        if (e.reason === "unsupported_format") throw new UnsupportedMediaTypeException(e.message);
        throw new BadRequestException(e.message);
      }
      throw e;
    }
  }

  /**
   * Serves an available file of the caller's workspace through the API, never through a public
   * or permanent link. Other workspaces' files answer 404, exactly like missing ones.
   */
  @Get(":id")
  @Header("X-Content-Type-Options", "nosniff")
  @Header("Cache-Control", "private, no-store")
  async download(@Req() request: ScopedRequest, @Param("id", new ParseUUIDPipe()) id: string) {
    const scope = requireScope(request);
    const file = await this.retrieval.open(scope.workspaceId, id);
    if (!file) throw new NotFoundException();

    return new StreamableFile(file.content, {
      type: file.record.mediaType,
      length: file.record.byteSize,
      disposition: attachmentDisposition(file.record.originalFilename),
    });
  }
}
