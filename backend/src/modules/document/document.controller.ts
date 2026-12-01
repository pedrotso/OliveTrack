import { Controller, Inject } from "@nestjs/common";
import { DocumentService } from "./document.service";

@Controller("document")
export class DocumentController {
  constructor(@Inject(DocumentService) readonly service: DocumentService) {}
}
