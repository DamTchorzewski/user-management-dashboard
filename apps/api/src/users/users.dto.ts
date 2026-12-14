import {
  bulkActionSchema,
  bulkResultSchema,
  createUserSchema,
  exportUsersQuerySchema,
  importReportSchema,
  importRequestSchema,
  listUsersQuerySchema,
  updateUserSchema,
  userPageSchema,
  userSchema,
} from "@umd/schemas";
import { createZodDto } from "nestjs-zod";

export class UserDto extends createZodDto(userSchema) {}
export class UserPageDto extends createZodDto(userPageSchema) {}
export class CreateUserDto extends createZodDto(createUserSchema) {}
export class UpdateUserDto extends createZodDto(updateUserSchema) {}
export class ListUsersQueryDto extends createZodDto(listUsersQuerySchema) {}
export class ExportUsersQueryDto extends createZodDto(exportUsersQuerySchema) {}
export class BulkActionDto extends createZodDto(bulkActionSchema) {}
export class BulkResultDto extends createZodDto(bulkResultSchema) {}
export class ImportRequestDto extends createZodDto(importRequestSchema) {}
export class ImportReportDto extends createZodDto(importReportSchema) {}
