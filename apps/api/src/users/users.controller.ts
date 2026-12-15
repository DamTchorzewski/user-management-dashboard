import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from "@nestjs/swagger";
import {
  type BulkResult,
  type ImportReport,
  type SessionToken,
  type User,
  type UserPage,
} from "@umd/schemas";
import { stringify } from "csv-stringify/sync";
import { type Response } from "express";
import { ZodSerializerDto } from "nestjs-zod";
import { type AuthContext } from "../auth/auth-context.js";
import { SessionTokenDto } from "../auth/auth.dto.js";
import { ACCESS_TOKEN_SECONDS } from "../auth/auth.service.js";
import { CurrentAuth, RequirePermissions, SessionOnly } from "../auth/decorators.js";
import { ErrorResponseDto } from "../common/error.dto.js";
import {
  BulkActionDto,
  BulkResultDto,
  CreateUserDto,
  ExportUsersQueryDto,
  ImportReportDto,
  ImportRequestDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UserDto,
  UserPageDto,
} from "./users.dto.js";
import { UsersService } from "./users.service.js";
import { csvSafe } from "../common/csv-safe.js";

const CSV_COLUMNS = [
  "id",
  "email",
  "name",
  "role",
  "status",
  "twoFactorEnabled",
  "lastLoginAt",
  "createdAt",
] as const;

@ApiTags("users")
@ApiBearerAuth()
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions("users:read")
  @ApiOkResponse({ type: UserPageDto })
  @ZodSerializerDto(UserPageDto)
  list(@Query() query: ListUsersQueryDto): Promise<UserPage> {
    return this.users.list(query);
  }

  @Get("export")
  @RequirePermissions("users:read")
  @ApiProduces("text/csv", "application/json")
  @ApiOkResponse({
    description: "The current view (filters and sort, or the selected ids), streamed.",
  })
  async export(@Query() query: ExportUsersQueryDto, @Res() response: Response): Promise<void> {
    const stamp = new Date().toISOString().slice(0, 10);
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="users-${stamp}.${query.format}"`,
    );
    response.setHeader("Cache-Control", "no-store");
    let total = 0;
    if (query.format === "csv") {
      response.type("text/csv; charset=utf-8");
      response.write(stringify([[...CSV_COLUMNS]]));
      for await (const page of this.users.exportRows(query)) {
        response.write(
          stringify(page.map((user) => CSV_COLUMNS.map((column) => csvSafe(user[column])))),
        );
        total += page.length;
      }
    } else {
      response.type("application/json; charset=utf-8");
      response.write("[");
      for await (const page of this.users.exportRows(query)) {
        response.write(
          `${total > 0 ? "," : ""}${page.map((user) => JSON.stringify(user)).join(",")}`,
        );
        total += page.length;
      }
      response.write("]");
    }
    await this.users.recordExport(total, query.format);
    response.end();
  }

  @Post("import/preview")
  @HttpCode(200)
  @RequirePermissions("users:write")
  @ApiOkResponse({ type: ImportReportDto, description: "Every row checked, nothing written." })
  @ZodSerializerDto(ImportReportDto)
  previewImport(
    @CurrentAuth() auth: AuthContext,
    @Body() body: ImportRequestDto,
  ): Promise<ImportReport> {
    return this.users.import(auth, body, false);
  }

  @Post("import")
  @HttpCode(200)
  @RequirePermissions("users:write")
  @ApiOkResponse({
    type: ImportReportDto,
    description: "Written only when every row is valid (`committed`).",
  })
  @ZodSerializerDto(ImportReportDto)
  commitImport(
    @CurrentAuth() auth: AuthContext,
    @Body() body: ImportRequestDto,
  ): Promise<ImportReport> {
    return this.users.import(auth, body, true);
  }

  @Post("bulk")
  @HttpCode(200)
  @RequirePermissions("users:write")
  @ApiOkResponse({ type: BulkResultDto })
  @ZodSerializerDto(BulkResultDto)
  bulk(@CurrentAuth() auth: AuthContext, @Body() body: BulkActionDto): Promise<BulkResult> {
    return this.users.bulk(auth, body);
  }

  @Get(":id")
  @RequirePermissions("users:read")
  @ApiOkResponse({ type: UserDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(UserDto)
  get(@Param("id", ParseUUIDPipe) id: string): Promise<User> {
    return this.users.get(id);
  }

  @Post()
  @RequirePermissions("users:write")
  @ApiCreatedResponse({
    type: UserDto,
    description: "Created as invited; the invitation e-mail is sent.",
  })
  @ApiConflictResponse({ type: ErrorResponseDto, description: "The e-mail is taken." })
  @ZodSerializerDto(UserDto)
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateUserDto): Promise<User> {
    return this.users.create(auth, body);
  }

  @Post(":id/invitation")
  @HttpCode(204)
  @RequirePermissions("users:write")
  @ApiNoContentResponse({
    description: "A new invitation link is sent; the old one stops working.",
  })
  async resendInvitation(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.users.resendInvitation(auth, id);
  }

  @Post(":id/impersonate")
  @HttpCode(200)
  @SessionOnly()
  @RequirePermissions("users:write")
  @ApiOkResponse({
    type: SessionTokenDto,
    description: "SuperAdmin only: a 15-minute token as this user.",
  })
  @ZodSerializerDto(SessionTokenDto)
  async impersonate(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<SessionToken> {
    const { accessToken, me } = await this.users.impersonate(auth, id);
    return { status: "signed_in", accessToken, expiresIn: ACCESS_TOKEN_SECONDS, me };
  }

  @Patch(":id")
  @RequirePermissions("users:write")
  @ApiOkResponse({ type: UserDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(UserDto)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: UpdateUserDto,
  ): Promise<User> {
    return this.users.update(auth, id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  @RequirePermissions("users:write")
  @ApiNoContentResponse({ description: "Soft delete: status `deleted`, sessions and tokens end." })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async remove(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.users.remove(auth, id);
  }
}
