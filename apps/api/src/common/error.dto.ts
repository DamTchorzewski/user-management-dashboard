import { errorResponseSchema } from "@umd/schemas";
import { createZodDto } from "nestjs-zod";

export class ErrorResponseDto extends createZodDto(errorResponseSchema) {}
