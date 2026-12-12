import {
  IsString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsArray,
  Min,
  MaxLength,
  IsNotEmpty,
  IsUUID,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PricingModality } from '../entities/publication.entity';

export class CreateSpaceDto {
  @IsNotEmpty({ message: 'El título es obligatorio' })
  @IsString()
  @MaxLength(150)
  title: string;

  @IsNotEmpty({ message: 'La descripción es obligatoria' })
  @IsString()
  description: string;

  @IsUUID('4', { message: 'El tipo de espacio debe ser un UUID válido' })
  tipoId: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  surfaceM2?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  capacityPeople?: number;

  @IsNotEmpty()
  @IsString()
  addressStreet: string;

  @IsNotEmpty()
  @IsString()
  commune: string;

  @IsOptional()
  @IsString()
  region?: string = 'Región Metropolitana';

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  locationToken?: string;

  @IsEnum(PricingModality)
  pricingMode: PricingModality;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  unitPrice: number;

  @IsOptional()
  @IsString()
  condiciones?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  amenityIds?: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsString({ each: true })
  images: string[];
}
