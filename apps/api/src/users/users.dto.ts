import {
  createUserSchema,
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
