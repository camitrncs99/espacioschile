import {
  IsDateString,
  IsBoolean,
  Equals,
  MaxLength,
  Matches,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @MaxLength(254)
  @IsEmail({}, { message: 'El correo electrónico no es válido' })
  email: string;

  @IsString()
  @MaxLength(72)
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  password: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  firstName: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(120)
  lastName: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(12)
  rut: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  gender?: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(80)
  nationality: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  birthDate: string;

  @IsBoolean()
  @Equals(true, { message: 'Debes aceptar los términos y condiciones.' })
  terms: boolean;
}

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}
