import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { AssignmentSubmissionStatus } from '../assignment.entity';

export class GradeSubmissionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  grade?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  feedback?: string;

  @ApiPropertyOptional({ enum: AssignmentSubmissionStatus })
  @IsOptional()
  @IsEnum(AssignmentSubmissionStatus)
  status?: AssignmentSubmissionStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isResubmission?: boolean;
}
