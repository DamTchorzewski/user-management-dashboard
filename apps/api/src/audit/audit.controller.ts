import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { type AuditPage, auditPageSchema, listAuditQuerySchema } from "@umd/schemas";
import { createZodDto, ZodSerializerDto } from "nestjs-zod";
import { RequirePermissions } from "../auth/decorators.js";
import { AuditLogService } from "./audit-log.service.js";

class AuditPageDto extends createZodDto(auditPageSchema) {}
class ListAuditQueryDto extends createZodDto(listAuditQuerySchema) {}

@ApiTags("audit")
@ApiBearerAuth()
@Controller("audit")
export class AuditController {
  constructor(private readonly log: AuditLogService) {}

  @Get()
  @RequirePermissions("audit:read")
  @ApiOkResponse({ type: AuditPageDto })
  @ZodSerializerDto(AuditPageDto)
  list(@Query() query: ListAuditQueryDto): Promise<AuditPage> {
    return this.log.list(query);
  }
}
