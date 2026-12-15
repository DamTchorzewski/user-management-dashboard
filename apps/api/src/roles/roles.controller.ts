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
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  createRoleSchema,
  type RoleInfo,
  roleListSchema,
  roleSchema,
  type Simulation,
  simulationSchema,
  updateRoleSchema,
} from "@umd/schemas";
import { createZodDto, ZodSerializerDto } from "nestjs-zod";
import { type AuthContext } from "../auth/auth-context.js";
import { CurrentAuth, RequirePermissions } from "../auth/decorators.js";
import { RolesService } from "./roles.service.js";

class RoleDto extends createZodDto(roleSchema) {}
class RoleListDto extends createZodDto(roleListSchema) {}
class CreateRoleDto extends createZodDto(createRoleSchema) {}
class UpdateRoleDto extends createZodDto(updateRoleSchema) {}
class SimulationDto extends createZodDto(simulationSchema) {}

@ApiTags("roles")
@ApiBearerAuth()
@Controller("roles")
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @RequirePermissions("users:read")
  @ApiOkResponse({ type: RoleListDto })
  @ZodSerializerDto(RoleListDto)
  list(): Promise<RoleInfo[]> {
    return this.roles.list();
  }

  @Get("simulate/:userId")
  @RequirePermissions("roles:manage")
  @ApiOkResponse({
    type: SimulationDto,
    description: "What one user, and each of their tokens, may do.",
  })
  @ZodSerializerDto(SimulationDto)
  simulate(@Param("userId", ParseUUIDPipe) userId: string): Promise<Simulation> {
    return this.roles.simulate(userId);
  }

  @Post()
  @RequirePermissions("roles:manage")
  @ApiCreatedResponse({ type: RoleDto })
  @ZodSerializerDto(RoleDto)
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateRoleDto): Promise<RoleInfo> {
    return this.roles.create(auth, body);
  }

  @Patch(":key")
  @RequirePermissions("roles:manage")
  @ApiOkResponse({ type: RoleDto })
  @ZodSerializerDto(RoleDto)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param("key") key: string,
    @Body() body: UpdateRoleDto,
  ): Promise<RoleInfo> {
    return this.roles.update(auth, key, body);
  }

  @Delete(":key")
  @HttpCode(204)
  @RequirePermissions("roles:manage")
  @ApiNoContentResponse({ description: "Only a custom role no user holds." })
  async remove(@CurrentAuth() auth: AuthContext, @Param("key") key: string): Promise<void> {
    await this.roles.remove(auth, key);
  }
}
