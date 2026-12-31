import { IsOptional, IsUUID } from 'class-validator';

export class LowerHandDto {
  @IsOptional()
  @IsUUID()
  userId?: string;
}
