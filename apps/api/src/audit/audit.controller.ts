import { Controller, Get, Query, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiProduces, ApiTags } from "@nestjs/swagger";
import {
  type AuditEntry,
  type AuditPage,
  auditPageSchema,
  exportAuditQuerySchema,
  listAuditQuerySchema,
} from "@umd/schemas";
import { stringify } from "csv-stringify/sync";
import { type Response } from "express";
import { createZodDto, ZodSerializerDto } from "nestjs-zod";
import { RequirePermissions } from "../auth/decorators.js";
import { csvSafe } from "../common/csv-safe.js";
import { AuditLogService } from "./audit-log.service.js";

class AuditPageDto extends createZodDto(auditPageSchema) {}
class ListAuditQueryDto extends createZodDto(listAuditQuerySchema) {}
class ExportAuditQueryDto extends createZodDto(exportAuditQuerySchema) {}

const CSV_HEADER = [
  "createdAt",
  "action",
  "actorEmail",
  "impersonatorEmail",
  "resourceType",
  "resourceId",
  "resourceLabel",
  "ip",
  "userAgent",
  "diff",
];

function csvRow(entry: AuditEntry): string[] {
  return [
    entry.createdAt,
    entry.action,
    entry.actor?.email,
    entry.impersonator?.email,
    entry.resourceType,
    entry.resourceId,
    entry.resourceLabel,
    entry.ip,
    entry.userAgent,
    entry.diff.length > 0 ? JSON.stringify(entry.diff) : "",
  ].map(csvSafe);
}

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

  @Get("export")
  @RequirePermissions("audit:read")
  @ApiProduces("text/csv", "application/json")
  @ApiOkResponse({ description: "The filtered log (same filters and sort as the list), streamed." })
  async export(@Query() query: ExportAuditQueryDto, @Res() response: Response): Promise<void> {
    const stamp = new Date().toISOString().slice(0, 10);
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="audit-log-${stamp}.${query.format}"`,
    );
    response.setHeader("Cache-Control", "no-store");
    let total = 0;
    if (query.format === "csv") {
      response.type("text/csv; charset=utf-8");
      response.write(stringify([CSV_HEADER]));
      for await (const page of this.log.exportRows(query)) {
        response.write(stringify(page.map(csvRow)));
        total += page.length;
      }
    } else {
      response.type("application/json; charset=utf-8");
      response.write("[");
      for await (const page of this.log.exportRows(query)) {
        response.write(
          `${total > 0 ? "," : ""}${page.map((entry) => JSON.stringify(entry)).join(",")}`,
        );
        total += page.length;
      }
      response.write("]");
    }
    await this.log.recordExport(total, query.format);
    response.end();
  }
}
