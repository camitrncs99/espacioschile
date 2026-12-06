import {
  IsString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsArray,
  Min,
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

  @Type(() => Number)
  @IsNumber()
  lat: number;

  @Type(() => Number)
  @IsNumber()
  lng: number;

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

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsString({ each: true })
  images?: string[];
}
